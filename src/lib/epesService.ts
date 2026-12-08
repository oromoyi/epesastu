import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { calculateScoreViaApi, DEFAULT_SYSTEM_SETTINGS, dispatchEmailNotificationApi } from './scoring';
import {
  AnonymizedFeedbackItem,
  AppNotification,
  AuditLog,
  Department,
  EvaluationCriterion,
  EvaluationForm,
  EvaluationPeriod,
  EvaluationResult,
  EvaluationSubmission,
  EvaluationType,
  EvaluatorAssignment,
  SystemSettings,
  UserDirectoryEntry,
  UserProfile,
  UserRole,
  VALIDATION_LIMITS,
} from '../types/epes';

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, VALIDATION_LIMITS.MAX_ID_LENGTH);
  return cleaned.length > 0 ? cleaned : `id_${Date.now()}`;
}

export function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return sanitizeId(`${prefix}_${Date.now()}_${rand}`);
}

function clampString(value: string, max: number): string {
  return (value ?? '').trim().slice(0, max);
}

// ---------------------------------------------------------------------------
// Audit Logging (Append-Only)
// ---------------------------------------------------------------------------
export async function logAuditEvent(params: {
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  resourceType: string;
  resourceId: string;
  details: string;
}): Promise<void> {
  const id = generateDocId('log');
  const path = `auditLogs/${id}`;
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      actorId: sanitizeId(params.actorId),
      actorName: clampString(params.actorName || 'User', VALIDATION_LIMITS.MAX_NAME_LENGTH),
      actorRole: params.actorRole,
      action: clampString(params.action, 100),
      resourceType: clampString(params.resourceType, 64),
      resourceId: clampString(params.resourceId, 128),
      details: clampString(params.details, VALIDATION_LIMITS.MAX_AUDIT_DETAILS_LENGTH),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ---------------------------------------------------------------------------
// System Settings
// ---------------------------------------------------------------------------
export async function fetchSystemSettings(): Promise<SystemSettings> {
  const path = 'systemSettings/default';
  try {
    const snap = await getDoc(doc(db, 'systemSettings', 'default'));
    if (snap.exists()) {
      return { id: snap.id, ...(snap.data() as Omit<SystemSettings, 'id'>) };
    }
    return { id: 'default', ...DEFAULT_SYSTEM_SETTINGS };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveSystemSettings(
  settings: Omit<SystemSettings, 'id' | 'updatedAt'>,
  actor: UserProfile
): Promise<void> {
  const path = 'systemSettings/default';
  try {
    const existing = await getDoc(doc(db, 'systemSettings', 'default'));
    const payload = {
      institutionName: clampString(settings.institutionName, 160),
      institutionNameAm: clampString(settings.institutionNameAm, 200),
      scoringStatus: settings.scoringStatus,
      weights: {
        self: Number(settings.weights.self),
        peer: Number(settings.weights.peer),
        superior: Number(settings.weights.superior),
        student: Number(settings.weights.student ?? 0),
      },
      thresholds: {
        outstanding: Number(settings.thresholds.outstanding),
        veryGood: Number(settings.thresholds.veryGood),
        good: Number(settings.thresholds.good),
        satisfactory: Number(settings.thresholds.satisfactory),
      },
      emailNotificationsEnabled: Boolean(settings.emailNotificationsEnabled),
      pushNotificationsEnabled: Boolean(settings.pushNotificationsEnabled),
      updatedBy: clampString(actor.fullName, 128),
      updatedAt: serverTimestamp(),
    };
    if (existing.exists()) {
      await updateDoc(doc(db, 'systemSettings', 'default'), payload);
    } else {
      await setDoc(doc(db, 'systemSettings', 'default'), payload);
    }
    await logAuditEvent({
      actorId: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'UPDATE_SYSTEM_SETTINGS',
      resourceType: 'systemSettings',
      resourceId: 'default',
      details: `Weights ${payload.weights.self}/${payload.weights.peer}/${payload.weights.superior}/${payload.weights.student} (${payload.scoringStatus})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------------------------------------------------------------------------
// Users & Non-PII Directory
// ---------------------------------------------------------------------------
export async function fetchAllUsersAdmin(): Promise<UserProfile[]> {
  try {
    const q = query(collection(db, 'users'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserProfile, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function fetchDirectory(isAdmin: boolean): Promise<UserDirectoryEntry[]> {
  try {
    const q = isAdmin
      ? query(collection(db, 'userDirectory'), limit(200))
      : query(collection(db, 'userDirectory'), where('status', '==', 'active'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserDirectoryEntry, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'userDirectory');
  }
}

export async function upsertEmployeeAdmin(
  employee: {
    uid?: string;
    employeeCode: string;
    fullName: string;
    email: string;
    phone?: string;
    role: UserRole;
    departmentId: string;
    departmentName: string;
    jobTitle: string;
    employmentDate?: string;
    status: 'active' | 'inactive';
    preferredLanguage: 'en' | 'am';
    isDemo?: boolean;
  },
  actor: UserProfile,
  isNew: boolean
): Promise<string> {
  const uid = isNew ? generateDocId('emp') : sanitizeId(employee.uid || '');
  const code = clampString(employee.employeeCode.toUpperCase(), 32).replace(/[^A-Z0-9-]/g, '-');
  try {
    const batch = writeBatch(db);
    const userRef = doc(db, 'users', uid);
    const dirRef = doc(db, 'userDirectory', uid);
    if (isNew) {
      batch.set(userRef, {
        uid,
        employeeCode: code.length >= 2 ? code : 'ASTU-001',
        fullName: clampString(employee.fullName, VALIDATION_LIMITS.MAX_NAME_LENGTH),
        email: clampString(employee.email.toLowerCase(), 160),
        phone: clampString(employee.phone || '', 32),
        role: employee.role,
        departmentId: employee.departmentId ? sanitizeId(employee.departmentId) : '',
        departmentName: clampString(employee.departmentName, 120),
        jobTitle: clampString(employee.jobTitle, 120),
        employmentDate: clampString(employee.employmentDate || new Date().toISOString().slice(0, 10), 32),
        status: employee.status,
        preferredLanguage: employee.preferredLanguage,
        isDemo: Boolean(employee.isDemo),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(dirRef, {
        uid,
        employeeCode: code.length >= 2 ? code : 'ASTU-001',
        fullName: clampString(employee.fullName, VALIDATION_LIMITS.MAX_NAME_LENGTH),
        role: employee.role,
        departmentId: employee.departmentId ? sanitizeId(employee.departmentId) : '',
        departmentName: clampString(employee.departmentName, 120),
        jobTitle: clampString(employee.jobTitle, 120),
        status: employee.status,
        isDemo: Boolean(employee.isDemo),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(userRef, {
        employeeCode: code.length >= 2 ? code : 'ASTU-001',
        fullName: clampString(employee.fullName, VALIDATION_LIMITS.MAX_NAME_LENGTH),
        email: clampString(employee.email.toLowerCase(), 160),
        phone: clampString(employee.phone || '', 32),
        role: employee.role,
        departmentId: employee.departmentId ? sanitizeId(employee.departmentId) : '',
        departmentName: clampString(employee.departmentName, 120),
        jobTitle: clampString(employee.jobTitle, 120),
        employmentDate: clampString(employee.employmentDate || '', 32),
        status: employee.status,
        preferredLanguage: employee.preferredLanguage,
        updatedAt: serverTimestamp(),
      });
      batch.set(
        dirRef,
        {
          uid,
          employeeCode: code.length >= 2 ? code : 'ASTU-001',
          fullName: clampString(employee.fullName, VALIDATION_LIMITS.MAX_NAME_LENGTH),
          role: employee.role,
          departmentId: employee.departmentId ? sanitizeId(employee.departmentId) : '',
          departmentName: clampString(employee.departmentName, 120),
          jobTitle: clampString(employee.jobTitle, 120),
          status: employee.status,
          isDemo: Boolean(employee.isDemo),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
    await batch.commit();
    await logAuditEvent({
      actorId: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: isNew ? 'CREATE_EMPLOYEE' : 'UPDATE_EMPLOYEE',
      resourceType: 'users',
      resourceId: uid,
      details: `${employee.fullName} (${employee.role}, ${employee.status})`,
    });
    return uid;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updateOwnProfile(
  uid: string,
  updates: { fullName: string; phone: string; jobTitle: string; preferredLanguage: 'en' | 'am' }
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid), {
      fullName: clampString(updates.fullName, 120),
      phone: clampString(updates.phone, 32),
      jobTitle: clampString(updates.jobTitle, 120),
      preferredLanguage: updates.preferredLanguage,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'userDirectory', uid), {
      fullName: clampString(updates.fullName, 120),
      jobTitle: clampString(updates.jobTitle, 120),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

// ---------------------------------------------------------------------------
// Departments
// ---------------------------------------------------------------------------
export async function fetchDepartments(isAdmin: boolean): Promise<Department[]> {
  try {
    const q = isAdmin
      ? query(collection(db, 'departments'), limit(100))
      : query(collection(db, 'departments'), where('status', '==', 'active'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Department, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'departments');
  }
}

export async function saveDepartment(
  dept: Omit<Department, 'id' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile,
  existingId?: string
): Promise<string> {
  const id = existingId ? sanitizeId(existingId) : generateDocId('dept');
  const rawCode = clampString(dept.code.toUpperCase(), 24)
    .replace(/[^A-Z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  const code = rawCode.length >= 2 ? rawCode : 'DEPT';
  try {
    if (existingId) {
      await updateDoc(doc(db, 'departments', id), {
        code,
        name: clampString(dept.name, 120),
        nameAm: clampString(dept.nameAm, 160),
        headId: dept.headId ? sanitizeId(dept.headId) : '',
        headName: clampString(dept.headName, 120),
        description: clampString(dept.description, 500),
        status: dept.status,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'departments', id), {
        code,
        name: clampString(dept.name, 120),
        nameAm: clampString(dept.nameAm, 160),
        headId: dept.headId ? sanitizeId(dept.headId) : '',
        headName: clampString(dept.headName, 120),
        description: clampString(dept.description, 500),
        status: dept.status,
        isDemo: Boolean(dept.isDemo),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await logAuditEvent({
      actorId: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: existingId ? 'UPDATE_DEPARTMENT' : 'CREATE_DEPARTMENT',
      resourceType: 'departments',
      resourceId: id,
      details: `${code} - ${dept.name}`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `departments/${id}`);
  }
}

export async function seedStandardAstuDepartmentsAdmin(actor: UserProfile): Promise<number> {
  const defaults = [
    {
      id: 'astu_dept_soeec',
      code: 'SOEEC',
      name: 'School of Electrical Engineering & Computing',
      nameAm: 'የኤሌክትሪካል ምህንድስና እና ኮምፒውቲንግ ትምህርት ቤት',
      description: 'Computer Science & Engineering, Software Engineering, Electronics & Communication, Electrical Power & Control.',
    },
    {
      id: 'astu_dept_somcme',
      code: 'SOMCME',
      name: 'School of Mechanical, Chemical & Materials Engineering',
      nameAm: 'የሜካኒካል፣ ኬሚካል እና ማቴሪያል ምህንድስና ትምህርት ቤት',
      description: 'Mechanical Engineering, Chemical Engineering, Materials Science & Engineering.',
    },
    {
      id: 'astu_dept_socea',
      code: 'SOCEA',
      name: 'School of Civil Engineering & Architecture',
      nameAm: 'የሲቪል ምህንድስና እና አርክቴክቸር ትምህርት ቤት',
      description: 'Civil Engineering, Architecture, Water Resources, and Urban Engineering.',
    },
    {
      id: 'astu_dept_soans',
      code: 'SOANS',
      name: 'School of Applied Natural Science',
      nameAm: 'የተግባራዊ ተፈጥሮ ሳይንስ ትምህርት ቤት',
      description: 'Applied Mathematics, Applied Physics, Applied Chemistry, Applied Biology, and Geology.',
    },
    {
      id: 'astu_dept_hrd',
      code: 'HRD',
      name: 'Human Resources & Institutional Development',
      nameAm: 'የሰው ሀብት እና ተቋማዊ ልማት ዳይሬክቶሬት',
      description: 'University-wide staffing, employee performance evaluation, and capacity development.',
    },
    {
      id: 'astu_dept_reg',
      code: 'REG',
      name: 'Office of the University Registrar',
      nameAm: 'የዩኒቨርሲቲ ሬጅስትራር ጽህፈት ቤት',
      description: 'Academic records, student enrollment, graduation verification, and institutional scheduling.',
    },
  ];

  const batch = writeBatch(db);
  const now = serverTimestamp();
  let added = 0;

  try {
    for (const d of defaults) {
      const ref = doc(db, 'departments', d.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        batch.set(ref, {
          code: d.code,
          name: d.name,
          nameAm: d.nameAm,
          headId: '',
          headName: 'Unassigned',
          description: d.description,
          status: 'active',
          isDemo: false,
          createdAt: now,
          updatedAt: now,
        });
        added++;
      }
    }
    if (added > 0) {
      await batch.commit();
      await logAuditEvent({
        actorId: actor.uid,
        actorName: actor.fullName,
        actorRole: actor.role,
        action: 'LOAD_ASTU_DEPARTMENTS',
        resourceType: 'departments',
        resourceId: 'astu_standard',
        details: `Initialized ${added} standard ASTU academic schools and administrative units`,
      });
    }
    return added;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'departments/astu_standard');
  }
}

export async function deleteDepartment(id: string, actor: UserProfile): Promise<void> {
  try {
    await deleteDoc(doc(db, 'departments', id));
    await logAuditEvent({
      actorId: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'DELETE_DEPARTMENT',
      resourceType: 'departments',
      resourceId: id,
      details: `Removed department ${id}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `departments/${id}`);
  }
}

// ---------------------------------------------------------------------------
// Evaluation Periods
// ---------------------------------------------------------------------------
export async function fetchEvaluationPeriods(isAdmin: boolean): Promise<EvaluationPeriod[]> {
  try {
    const q = isAdmin
      ? query(collection(db, 'evaluationPeriods'), limit(60))
      : query(
          collection(db, 'evaluationPeriods'),
          where('status', 'in', ['upcoming', 'active', 'closed']),
          limit(60)
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EvaluationPeriod, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'evaluationPeriods');
  }
}

export async function saveEvaluationPeriod(
  period: Omit<EvaluationPeriod, 'id' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile,
  existingId?: string
): Promise<string> {
  const id = existingId ? sanitizeId(existingId) : generateDocId('period');
  try {
    const payload = {
      title: clampString(period.title, 140),
      titleAm: clampString(period.titleAm, 180),
      academicYear: clampString(period.academicYear, 24),
      startDate: clampString(period.startDate, 32),
      endDate: clampString(period.endDate, 32),
      status: period.status,
      enabledTypes: period.enabledTypes.length > 0 ? period.enabledTypes : (['self', 'peer', 'superior'] as EvaluationType[]),
      scoringConfigStatus: period.scoringConfigStatus,
      updatedAt: serverTimestamp(),
    };
    if (existingId) {
      await updateDoc(doc(db, 'evaluationPeriods', id), payload);
    } else {
      await setDoc(doc(db, 'evaluationPeriods', id), {
        ...payload,
        isDemo: Boolean(period.isDemo),
        createdAt: serverTimestamp(),
      });
    }
    await logAuditEvent({
      actorId: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: existingId ? 'UPDATE_PERIOD' : 'CREATE_PERIOD',
      resourceType: 'evaluationPeriods',
      resourceId: id,
      details: `${period.title} (${period.status})`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `evaluationPeriods/${id}`);
  }
}

// ---------------------------------------------------------------------------
// Evaluation Criteria
// ---------------------------------------------------------------------------
export async function fetchCriteria(isAdmin: boolean): Promise<EvaluationCriterion[]> {
  try {
    const q = isAdmin
      ? query(collection(db, 'evaluationCriteria'), limit(100))
      : query(collection(db, 'evaluationCriteria'), where('isActive', '==', true), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EvaluationCriterion, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'evaluationCriteria');
  }
}

export async function saveCriterion(
  criterion: Omit<EvaluationCriterion, 'id' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile,
  existingId?: string
): Promise<string> {
  const id = existingId ? sanitizeId(existingId) : generateDocId('crit');
  try {
    const payload = {
      title: clampString(criterion.title, 140),
      titleAm: clampString(criterion.titleAm, 180),
      description: clampString(criterion.description, 600),
      descriptionAm: clampString(criterion.descriptionAm, 600),
      category: clampString(criterion.category, 64),
      maxScore: Math.min(100, Math.max(1, Number(criterion.maxScore))),
      weight: Math.min(100, Math.max(1, Number(criterion.weight))),
      applicableTypes:
        criterion.applicableTypes.length > 0
          ? criterion.applicableTypes
          : (['self', 'peer', 'superior'] as EvaluationType[]),
      isActive: Boolean(criterion.isActive),
      updatedAt: serverTimestamp(),
    };
    if (existingId) {
      await updateDoc(doc(db, 'evaluationCriteria', id), payload);
    } else {
      await setDoc(doc(db, 'evaluationCriteria', id), {
        ...payload,
        isDemo: Boolean(criterion.isDemo),
        createdAt: serverTimestamp(),
      });
    }
    await logAuditEvent({
      actorId: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: existingId ? 'UPDATE_CRITERION' : 'CREATE_CRITERION',
      resourceType: 'evaluationCriteria',
      resourceId: id,
      details: `${criterion.title} (${criterion.category})`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `evaluationCriteria/${id}`);
  }
}

export async function deleteCriterion(id: string, actor: UserProfile): Promise<void> {
  try {
    await deleteDoc(doc(db, 'evaluationCriteria', id));
    await logAuditEvent({
      actorId: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'DELETE_CRITERION',
      resourceType: 'evaluationCriteria',
      resourceId: id,
      details: `Removed criterion ${id}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `evaluationCriteria/${id}`);
  }
}

export async function seedStudentCriteriaAdmin(actor: UserProfile): Promise<number> {
  const templates = [
    {
      id: 'crit_student_delivery',
      title: 'Course Delivery, Clarity & Subject Mastery',
      titleAm: 'የትምህርት አሰጣጥ ግልጽነት እና የትምህርት ዕውቀት',
      description: 'Explains concepts clearly, links theory to practical ASTU engineering/lab examples, and maintains organized lectures.',
      descriptionAm: 'ጽንሰ-ሀሳቦችን በግልጽ ያስረዳል፣ ንድፈ-ሀሳብን ከተግባር እና ላቦራቶሪ ጋር ያገናኛል።',
      category: 'Student Evaluation',
      maxScore: 100,
      weight: 30,
      applicableTypes: ['student'] as EvaluationType[],
    },
    {
      id: 'crit_student_assessment',
      title: 'Fairness in Grading & Timely Feedback',
      titleAm: 'ፍትሃዊ ምዘና እና ወቅታዊ ግብረመልስ',
      description: 'Evaluates exams, labs, and assignments objectively based on clear rubrics and returns feedback on time.',
      descriptionAm: 'ፈተናዎችን እና የቤት ስራዎችን በፍትሃዊነት ይመዝናል፣ ግብረመልስን በወቅቱ ይመልሳል።',
      category: 'Student Evaluation',
      maxScore: 100,
      weight: 25,
      applicableTypes: ['student'] as EvaluationType[],
    },
    {
      id: 'crit_student_support',
      title: 'Availability, Mentoring & Student Support',
      titleAm: 'ተደራሽነት፣ አማካሪነት እና የተማሪ ድጋፍ',
      description: 'Accessible during consultation hours, encourages student questions, and supports academic/project advising.',
      descriptionAm: 'በማማከር ሰዓታት ይገኛል፣ የተማሪዎችን ጥያቄዎች ያበረታታል እና የፕሮጀክት ድጋፍ ይሰጣል።',
      category: 'Student Evaluation',
      maxScore: 100,
      weight: 25,
      applicableTypes: ['student'] as EvaluationType[],
    },
    {
      id: 'crit_student_conduct',
      title: 'Punctuality, Respect & Classroom Professionalism',
      titleAm: 'ሰዓት አክባሪነት፣ አክብሮት እና የክፍል ስነ-ምግባር',
      description: 'Starts and ends classes on schedule, treats students respectfully, and fosters an inclusive learning environment.',
      descriptionAm: 'ክፍሎችን በሰዓቱ ይጀምራል፣ ተማሪዎችን በአክብሮት ያስተናግዳል እና አሳታፊ የመማሪያ አካባቢ ይፈጥራል።',
      category: 'Student Evaluation',
      maxScore: 100,
      weight: 20,
      applicableTypes: ['student'] as EvaluationType[],
    },
  ];

  const batch = writeBatch(db);
  const now = serverTimestamp();
  let added = 0;

  try {
    for (const tpl of templates) {
      const ref = doc(db, 'evaluationCriteria', tpl.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        batch.set(ref, {
          title: tpl.title,
          titleAm: tpl.titleAm,
          description: tpl.description,
          descriptionAm: tpl.descriptionAm,
          category: tpl.category,
          maxScore: tpl.maxScore,
          weight: tpl.weight,
          applicableTypes: tpl.applicableTypes,
          isActive: true,
          isDemo: false,
          createdAt: now,
          updatedAt: now,
        });
        added++;
      }
    }
    if (added > 0) {
      await batch.commit();
      await logAuditEvent({
        actorId: actor.uid,
        actorName: actor.fullName,
        actorRole: actor.role,
        action: 'ADD_STUDENT_CRITERIA_SET',
        resourceType: 'evaluationCriteria',
        resourceId: 'student_defaults',
        details: `Added ${added} standard ASTU student-to-employee evaluation criteria`,
      });
    }
    return added;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'evaluationCriteria/student_defaults');
  }
}

// ---------------------------------------------------------------------------
// Evaluation Forms
// ---------------------------------------------------------------------------
export async function fetchForms(isAdmin: boolean): Promise<EvaluationForm[]> {
  try {
    const q = isAdmin
      ? query(collection(db, 'evaluationForms'), limit(100))
      : query(collection(db, 'evaluationForms'), where('status', '==', 'published'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EvaluationForm, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'evaluationForms');
  }
}

export async function saveForm(
  form: Omit<EvaluationForm, 'id' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile,
  existingId?: string
): Promise<string> {
  const id = existingId ? sanitizeId(existingId) : generateDocId('form');
  try {
    const payload = {
      title: clampString(form.title, 140),
      titleAm: clampString(form.titleAm, 180),
      evaluationType: form.evaluationType,
      periodId: sanitizeId(form.periodId),
      criteriaIds: form.criteriaIds.slice(0, VALIDATION_LIMITS.MAX_CRITERIA_PER_FORM),
      instructions: clampString(form.instructions, 1000),
      instructionsAm: clampString(form.instructionsAm, 1000),
      status: form.status,
      updatedAt: serverTimestamp(),
    };
    if (existingId) {
      await updateDoc(doc(db, 'evaluationForms', id), payload);
    } else {
      await setDoc(doc(db, 'evaluationForms', id), {
        ...payload,
        isDemo: Boolean(form.isDemo),
        createdAt: serverTimestamp(),
      });
    }
    await logAuditEvent({
      actorId: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: existingId ? 'UPDATE_FORM' : 'CREATE_FORM',
      resourceType: 'evaluationForms',
      resourceId: id,
      details: `${form.title} (${form.evaluationType})`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `evaluationForms/${id}`);
  }
}

export async function initializeDefaultFormsForPeriodAdmin(params: {
  period: EvaluationPeriod;
  existingCriteria: EvaluationCriterion[];
  existingForms: EvaluationForm[];
  actor: UserProfile;
}): Promise<number> {
  const { period, existingCriteria, existingForms, actor } = params;
  const now = serverTimestamp();

  // Ensure both staff and student criteria exist first
  let staffCritIds = existingCriteria
    .filter((c) => c.isActive && c.applicableTypes.some((t) => t !== 'student'))
    .map((c) => c.id);
  let studentCritIds = existingCriteria
    .filter((c) => c.isActive && c.applicableTypes.includes('student'))
    .map((c) => c.id);

  if (staffCritIds.length === 0) {
    const coreBatch = writeBatch(db);
    const coreTemplates = [
      {
        id: 'crit_astu_teaching',
        title: 'Teaching, Research & Technical Execution',
        titleAm: 'የማስተማር፣ ምርምር እና ቴክኒካዊ ስራ አፈጻጸም',
        description: 'Quality of course delivery, lab instruction, research output, or technical execution.',
        descriptionAm: 'የትምህርት አሰጣጥ፣ የላቦራቶሪ መመሪያ እና የቴክኒክ ስራ ጥራት።',
        category: 'Core Competency',
        weight: 30,
      },
      {
        id: 'crit_astu_teamwork',
        title: 'Collaboration & Institutional Collegiality',
        titleAm: 'የቡድን ስራ እና ተቋማዊ ትብብር',
        description: 'Constructive teamwork within schools, committees, and knowledge sharing.',
        descriptionAm: 'በትምህርት ክፍሎች ውስጥ ገንቢ የቡድን ስራ እና ትብብር።',
        category: 'Teamwork',
        weight: 20,
      },
      {
        id: 'crit_astu_ethics',
        title: 'Accountability, Timeliness & Ethics',
        titleAm: 'ተጠያቂነት፣ ሰዓት አክባሪነት እና ስነ-ምግባር',
        description: 'Adherence to schedules, transparent reporting, and professional ethics.',
        descriptionAm: 'የጊዜ ሰሌዳን ማክበር እና የሙያ ስነ-ምግባር መጠበቅ።',
        category: 'Professionalism',
        weight: 25,
      },
      {
        id: 'crit_astu_innovation',
        title: 'Innovation & Continuous Improvement',
        titleAm: 'ፈጠራ እና ቀጣይነት ያለው መሻሻል',
        description: 'Proactive problem solving, modernization, and community service impact.',
        descriptionAm: 'ችግር ፈቺነት እና ቀጣይነት ያለው መሻሻል።',
        category: 'Innovation',
        weight: 25,
      },
    ];
    for (const c of coreTemplates) {
      const ref = doc(db, 'evaluationCriteria', c.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        coreBatch.set(ref, {
          ...c,
          maxScore: 100,
          applicableTypes: ['self', 'peer', 'superior'],
          isActive: true,
          isDemo: false,
          createdAt: now,
          updatedAt: now,
        });
      }
    }
    await coreBatch.commit();
    staffCritIds = coreTemplates.map((c) => c.id);
  }

  if (studentCritIds.length === 0) {
    await seedStudentCriteriaAdmin(actor);
    studentCritIds = [
      'crit_student_delivery',
      'crit_student_assessment',
      'crit_student_support',
      'crit_student_conduct',
    ];
  }

  const formSpecs: Array<{
    type: EvaluationType;
    title: string;
    titleAm: string;
    criteriaIds: string[];
    instructions: string;
    instructionsAm: string;
  }> = [
    {
      type: 'self',
      title: `Self-Evaluation Form — ${period.title}`.slice(0, 140),
      titleAm: `የግል ምዘና ቅጽ — ${period.titleAm || period.title}`.slice(0, 180),
      criteriaIds: staffCritIds.slice(0, 10),
      instructions: 'Rate your performance objectively from 0 to 100 per indicator and include supporting explanations.',
      instructionsAm: 'በእያንዳንዱ መስፈርት የግል አፈጻጸምዎን ከ0 እስከ 100 ይመዝኑና ማብራሪያ ያክሉ።',
    },
    {
      type: 'peer',
      title: `Peer Evaluation Form — ${period.title}`.slice(0, 140),
      titleAm: `የአቻ ምዘና ቅጽ — ${period.titleAm || period.title}`.slice(0, 180),
      criteriaIds: staffCritIds.slice(0, 10),
      instructions: 'Provide fair, constructive peer ratings. Your identity remains strictly confidential.',
      instructionsAm: 'ፍትሃዊ እና ገንቢ የአቻ ምዘና ይስጡ። ማንነትዎ በሚስጥር ይጠበቃል።',
    },
    {
      type: 'superior',
      title: `Superior Assessment Form — ${period.title}`.slice(0, 140),
      titleAm: `የቅርብ ኃላፊ ምዘና ቅጽ — ${period.titleAm || period.title}`.slice(0, 180),
      criteriaIds: staffCritIds.slice(0, 10),
      instructions: 'Assess employee performance against departmental objectives and add development recommendations.',
      instructionsAm: 'ከትምህርት ክፍሉ ግቦች ጋር ያለውን አፈጻጸም ይገምግሙና የማሻሻያ ምክረ ሀሳብ ይስጡ።',
    },
    {
      type: 'student',
      title: `Student Evaluation of Employee Form — ${period.title}`.slice(0, 140),
      titleAm: `የተማሪዎች የሰራተኛ ምዘና ቅጽ — ${period.titleAm || period.title}`.slice(0, 180),
      criteriaIds: studentCritIds.slice(0, 10),
      instructions: 'Evaluate your assigned instructor or employee fairly. Your student identity is strictly protected.',
      instructionsAm: 'የተመደበልዎትን መምህር ወይም ሰራተኛ በፍትሃዊነት ይመዝኑ። ማንነትዎ በሚስጥር ይጠበቃል።',
    },
  ];

  const batch = writeBatch(db);
  let created = 0;
  try {
    for (const spec of formSpecs) {
      const alreadyExists = existingForms.some(
        (f) => f.periodId === period.id && f.evaluationType === spec.type
      );
      if (alreadyExists) continue;
      const formId = sanitizeId(`form_${period.id}_${spec.type}`);
      const snap = await getDoc(doc(db, 'evaluationForms', formId));
      if (snap.exists()) continue;
      batch.set(doc(db, 'evaluationForms', formId), {
        title: spec.title,
        titleAm: spec.titleAm,
        evaluationType: spec.type,
        periodId: period.id,
        criteriaIds: spec.criteriaIds,
        instructions: spec.instructions,
        instructionsAm: spec.instructionsAm,
        status: 'published',
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      });
      created++;
    }
    if (created > 0) {
      await batch.commit();
      await logAuditEvent({
        actorId: actor.uid,
        actorName: actor.fullName,
        actorRole: actor.role,
        action: 'INITIALIZE_PERIOD_FORMS',
        resourceType: 'evaluationForms',
        resourceId: period.id,
        details: `Created ${created} published evaluation forms for ${period.title}`,
      });
    }
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `evaluationForms/${period.id}`);
  }
}

// ---------------------------------------------------------------------------
// Evaluator Assignments (Confidential)
// ---------------------------------------------------------------------------
export async function fetchAssignmentsForRole(
  user: UserProfile,
  isAdminMode: boolean
): Promise<EvaluatorAssignment[]> {
  try {
    if (isAdminMode && user.role === 'admin') {
      const snap = await getDocs(query(collection(db, 'evaluatorAssignments'), limit(300)));
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EvaluatorAssignment, 'id'>) }));
    }
    const q =
      user.role === 'student'
        ? query(
            collection(db, 'evaluatorAssignments'),
            where('evaluatorId', '==', user.uid),
            where('evaluationType', '==', 'student'),
            limit(100)
          )
        : query(
            collection(db, 'evaluatorAssignments'),
            where('evaluatorId', '==', user.uid),
            limit(100)
          );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EvaluatorAssignment, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'evaluatorAssignments');
  }
}

export async function createAssignment(
  assignment: Omit<EvaluatorAssignment, 'id' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile,
  recipientEmail?: string
): Promise<{ id: string; alreadyExisted: boolean }> {
  // Deterministic ID prevents duplicate evaluator-candidate-period-type assignments
  const id = sanitizeId(
    `${assignment.periodId}_${assignment.evaluationType}_${assignment.candidateId}_${assignment.evaluatorId}`
  );
  try {
    let alreadyExists = false;
    try {
      const existing = await getDoc(doc(db, 'evaluatorAssignments', id));
      alreadyExists = existing.exists();
    } catch {
      alreadyExists = false;
    }
    if (alreadyExists) {
      return { id, alreadyExisted: true };
    }
    const safeCandidateName = clampString(assignment.candidateName, 120);
    const safeEvaluatorName = clampString(assignment.evaluatorName, 120);
    await setDoc(doc(db, 'evaluatorAssignments', id), {
      periodId: sanitizeId(assignment.periodId),
      formId: sanitizeId(assignment.formId),
      candidateId: sanitizeId(assignment.candidateId),
      candidateName: safeCandidateName.length >= 2 ? safeCandidateName : 'ASTU Employee',
      candidateDepartmentId: assignment.candidateDepartmentId ? sanitizeId(assignment.candidateDepartmentId) : '',
      candidateDepartmentName: clampString(assignment.candidateDepartmentName || 'Unassigned', 120),
      evaluatorId: sanitizeId(assignment.evaluatorId),
      evaluatorName: safeEvaluatorName.length >= 2 ? safeEvaluatorName : 'ASTU Evaluator',
      evaluationType: assignment.evaluationType,
      status: assignment.status,
      dueDate: clampString(assignment.dueDate, 32),
      isDemo: Boolean(assignment.isDemo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    try {
      await createNotification({
        recipientId: assignment.evaluatorId,
        title: `New ${assignment.evaluationType.toUpperCase()} Evaluation Assigned`,
        titleAm: `አዲስ የ${
          assignment.evaluationType === 'self'
            ? 'ግል'
            : assignment.evaluationType === 'peer'
              ? 'አቻ'
              : assignment.evaluationType === 'student'
                ? 'ተማሪ'
                : 'ቅርብ ኃላፊ'
        } ምዘና ተመድቧል`,
        message: `You have been assigned to complete a ${assignment.evaluationType} evaluation for ${assignment.candidateName} by ${assignment.dueDate}.`,
        messageAm: `ለ${assignment.candidateName} የምዘና ቅጽ እስከ ${assignment.dueDate} ድረስ እንዲሞሉ ተመድበዋል።`,
        type: 'assignment',
        recipientEmail,
        recipientName: assignment.evaluatorName,
      });
    } catch (notifErr) {
      console.warn('Assignment notification skipped:', notifErr);
    }

    try {
      await logAuditEvent({
        actorId: actor.uid,
        actorName: actor.fullName,
        actorRole: actor.role,
        action: 'ASSIGN_EVALUATOR',
        resourceType: 'evaluatorAssignments',
        resourceId: id,
        details: `${assignment.evaluationType}: ${assignment.evaluatorName} -> ${assignment.candidateName}`,
      });
    } catch (auditErr) {
      console.warn('Assignment audit log skipped:', auditErr);
    }
    return { id, alreadyExisted: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `evaluatorAssignments/${id}`);
  }
}

export async function deleteAssignment(id: string, actor: UserProfile): Promise<void> {
  try {
    await deleteDoc(doc(db, 'evaluatorAssignments', id));
    await logAuditEvent({
      actorId: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'DELETE_ASSIGNMENT',
      resourceType: 'evaluatorAssignments',
      resourceId: id,
      details: `Removed assignment ${id}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `evaluatorAssignments/${id}`);
  }
}

// ---------------------------------------------------------------------------
// Evaluations (Confidential Draft & Final Submission)
// ---------------------------------------------------------------------------
export async function fetchEvaluationsForUser(
  user: UserProfile,
  isAdminFullView: boolean
): Promise<EvaluationSubmission[]> {
  try {
    const q =
      isAdminFullView && user.role === 'admin'
        ? query(collection(db, 'evaluations'), limit(300))
        : user.role === 'student'
          ? query(
              collection(db, 'evaluations'),
              where('evaluatorId', '==', user.uid),
              where('evaluationType', '==', 'student'),
              limit(100)
            )
          : query(collection(db, 'evaluations'), where('evaluatorId', '==', user.uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EvaluationSubmission, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'evaluations');
  }
}

export async function saveEvaluationSubmission(params: {
  assignment: EvaluatorAssignment;
  ratings: Record<string, number>;
  totalScore: number;
  comments: string;
  recommendations: string;
  status: 'draft' | 'submitted';
  actor: UserProfile;
}): Promise<string> {
  const { assignment, ratings, totalScore, comments, recommendations, status, actor } = params;
  const evalId = sanitizeId(
    `${assignment.periodId}_${assignment.evaluationType}_${assignment.candidateId}_${assignment.evaluatorId}`
  );
  const clampedScore = Number(Math.min(100, Math.max(0, totalScore)).toFixed(2));
  const submittedAt = status === 'submitted' ? new Date().toISOString() : '';

  try {
    let evalExists = false;
    try {
      const existing = await getDoc(doc(db, 'evaluations', evalId));
      evalExists = existing.exists();
    } catch {
      evalExists = false;
    }
    const batch = writeBatch(db);
    const evalRef = doc(db, 'evaluations', evalId);

    if (evalExists) {
      batch.update(evalRef, {
        ratings,
        totalScore: clampedScore,
        comments: clampString(comments, VALIDATION_LIMITS.MAX_COMMENTS_LENGTH),
        recommendations: clampString(recommendations, VALIDATION_LIMITS.MAX_RECOMMENDATIONS_LENGTH),
        status,
        submittedAt,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(evalRef, {
        periodId: assignment.periodId,
        assignmentId: assignment.id,
        formId: assignment.formId,
        candidateId: assignment.candidateId,
        evaluatorId: assignment.evaluatorId,
        departmentId: assignment.candidateDepartmentId || '',
        evaluationType: assignment.evaluationType,
        ratings,
        totalScore: clampedScore,
        comments: clampString(comments, VALIDATION_LIMITS.MAX_COMMENTS_LENGTH),
        recommendations: clampString(recommendations, VALIDATION_LIMITS.MAX_RECOMMENDATIONS_LENGTH),
        status,
        isDemo: Boolean(assignment.isDemo),
        submittedAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(doc(db, 'evaluatorAssignments', assignment.id), {
      status: status === 'submitted' ? 'completed' : 'in_progress',
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    if (status === 'submitted') {
      try {
        await createNotification({
          recipientId: actor.uid,
          title: 'Evaluation Submitted Successfully',
          titleAm: 'ምዘናው በተሳካ ሁኔታ ቀርቧል',
          message: `Your ${assignment.evaluationType} evaluation for ${assignment.candidateName} has been recorded (${clampedScore.toFixed(1)}%).`,
          messageAm: `ለ${assignment.candidateName} የሞሉት ምዘና በተሳካ ሁኔታ ተመዝግቧል (${clampedScore.toFixed(1)}%)።`,
          type: 'submission',
          recipientEmail: actor.email,
          recipientName: actor.fullName,
        });
      } catch (notifErr) {
        console.warn('Submission notification skipped:', notifErr);
      }
      try {
        await logAuditEvent({
          actorId: actor.uid,
          actorName: actor.fullName,
          actorRole: actor.role,
          action: 'SUBMIT_EVALUATION',
          resourceType: 'evaluations',
          resourceId: evalId,
          details: `Submitted ${assignment.evaluationType} evaluation for candidate ${assignment.candidateId}`,
        });
      } catch (auditErr) {
        console.warn('Submission audit log skipped:', auditErr);
      }
    }
    return evalId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `evaluations/${evalId}`);
  }
}

export async function updateEvaluationAdmin(params: {
  evaluation: EvaluationSubmission;
  ratings: Record<string, number>;
  totalScore: number;
  comments: string;
  recommendations: string;
  status: 'draft' | 'submitted' | 'reopened';
  actor: UserProfile;
}): Promise<void> {
  const { evaluation, ratings, totalScore, comments, recommendations, status, actor } = params;
  const clampedScore = Number(Math.min(100, Math.max(0, totalScore)).toFixed(2));
  const submittedAt =
    status === 'submitted' ? evaluation.submittedAt || new Date().toISOString() : '';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'evaluations', evaluation.id), {
      ratings,
      totalScore: clampedScore,
      comments: clampString(comments, VALIDATION_LIMITS.MAX_COMMENTS_LENGTH),
      recommendations: clampString(recommendations, VALIDATION_LIMITS.MAX_RECOMMENDATIONS_LENGTH),
      status,
      submittedAt,
      updatedAt: serverTimestamp(),
    });
    if (evaluation.assignmentId) {
      const assignSnap = await getDoc(doc(db, 'evaluatorAssignments', evaluation.assignmentId));
      if (assignSnap.exists()) {
        batch.update(doc(db, 'evaluatorAssignments', evaluation.assignmentId), {
          status:
            status === 'submitted'
              ? 'completed'
              : status === 'reopened'
                ? 'reopened'
                : 'in_progress',
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
    await logAuditEvent({
      actorId: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'ADMIN_EDIT_EVALUATION',
      resourceType: 'evaluations',
      resourceId: evaluation.id,
      details: `Updated ${evaluation.evaluationType} evaluation (${clampedScore.toFixed(1)}%, ${status})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `evaluations/${evaluation.id}`);
  }
}

export async function reopenEvaluationAdmin(
  evaluation: EvaluationSubmission,
  actor: UserProfile
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'evaluations', evaluation.id), {
      status: 'reopened',
      updatedAt: serverTimestamp(),
    });
    if (evaluation.assignmentId) {
      const assignSnap = await getDoc(doc(db, 'evaluatorAssignments', evaluation.assignmentId));
      if (assignSnap.exists()) {
        batch.update(doc(db, 'evaluatorAssignments', evaluation.assignmentId), {
          status: 'reopened',
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
    await logAuditEvent({
      actorId: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'REOPEN_EVALUATION',
      resourceType: 'evaluations',
      resourceId: evaluation.id,
      details: `Reopened ${evaluation.evaluationType} evaluation for authorized revision`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `evaluations/${evaluation.id}`);
  }
}

// ---------------------------------------------------------------------------
// Evaluation Results (Weighted Engine + Strictly Anonymized Feedback)
// ---------------------------------------------------------------------------
export async function fetchResultsForRole(
  user: UserProfile,
  activeRoleView: UserRole
): Promise<EvaluationResult[]> {
  // Students evaluate employees only and never read employee evaluation results
  if (user.role === 'student' || activeRoleView === 'student') {
    return [];
  }
  try {
    let q;
    if (user.role === 'admin' && activeRoleView === 'admin') {
      q = query(collection(db, 'evaluationResults'), limit(300));
    } else if (user.role === 'superior' && user.departmentId) {
      q = query(
        collection(db, 'evaluationResults'),
        where('departmentId', '==', user.departmentId),
        limit(150)
      );
    } else {
      q = query(
        collection(db, 'evaluationResults'),
        where('candidateId', '==', user.uid),
        limit(60)
      );
    }
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EvaluationResult, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'evaluationResults');
  }
}

export async function recalculatePeriodResultsAdmin(params: {
  period: EvaluationPeriod;
  settings: SystemSettings;
  directory: UserDirectoryEntry[];
  evaluations: EvaluationSubmission[];
  actor: UserProfile;
}): Promise<{ processed: number; finalized: number; incomplete: number }> {
  const { period, settings, directory, evaluations, actor } = params;
  const periodEvals = evaluations.filter(
    (e) => e.periodId === period.id && e.status === 'submitted'
  );

  // Collect all unique candidates who have at least one submitted evaluation in this period
  const candidateIds = Array.from(new Set(periodEvals.map((e) => e.candidateId)));
  let finalized = 0;
  let incomplete = 0;

  for (const candidateId of candidateIds) {
    const candidate = directory.find((u) => u.uid === candidateId);
    const candidateEvals = periodEvals.filter((e) => e.candidateId === candidateId);
    const selfEval = candidateEvals.find((e) => e.evaluationType === 'self');
    const peerEvals = candidateEvals.filter((e) => e.evaluationType === 'peer');
    const superiorEval = candidateEvals.find((e) => e.evaluationType === 'superior');
    const studentEvals = candidateEvals.filter((e) => e.evaluationType === 'student');

    const calc = await calculateScoreViaApi({
      selfScore: selfEval ? selfEval.totalScore : null,
      peerScores: peerEvals.map((p) => p.totalScore),
      superiorScore: superiorEval ? superiorEval.totalScore : null,
      studentScores: studentEvals.map((s) => s.totalScore),
      weights: settings.weights,
      thresholds: settings.thresholds,
      requiredTypes: period.enabledTypes,
      configStatus: settings.scoringStatus,
    });

    // STRICT CONFIDENTIALITY: Strip evaluatorId & evaluatorName completely
    // IMPORTANT: Never emit `undefined` values inside Firestore array objects!
    const buildFeedback = (
      type: 'peer' | 'superior' | 'student',
      comment: string,
      recommendation: string
    ): AnonymizedFeedbackItem => {
      const rec = recommendation.trim();
      return rec.length > 0
        ? { type, comment: comment.trim(), recommendation: rec }
        : { type, comment: comment.trim() };
    };

    const anonymizedFeedback: AnonymizedFeedbackItem[] = [
      ...peerEvals
        .filter((p) => p.comments.trim().length > 0)
        .map((p) => buildFeedback('peer', p.comments, p.recommendations)),
      ...studentEvals
        .filter((s) => s.comments.trim().length > 0)
        .map((s) => buildFeedback('student', s.comments, s.recommendations)),
      ...(superiorEval && superiorEval.comments.trim().length > 0
        ? [buildFeedback('superior', superiorEval.comments, superiorEval.recommendations)]
        : []),
    ].slice(0, VALIDATION_LIMITS.MAX_FEEDBACK_ITEMS);

    const resultId = sanitizeId(`${period.id}_${candidateId}`);
    const existingSnap = await getDoc(doc(db, 'evaluationResults', resultId));
    const prevCount = existingSnap.exists()
      ? Number((existingSnap.data() as { calculationCount?: number }).calculationCount || 0)
      : 0;

    const mutableFields = {
      periodTitle: clampString(period.title, 140),
      candidateName: clampString(candidate?.fullName || 'ASTU Employee', 120),
      departmentId: candidate?.departmentId || candidateEvals[0]?.departmentId || '',
      departmentName: clampString(candidate?.departmentName || 'General', 120),
      selfScore: calc.selfScore,
      peerScore: calc.peerScore,
      superiorScore: calc.superiorScore,
      studentScore: calc.studentScore,
      finalScore: calc.finalScore,
      category: calc.category,
      weightsSnapshot: {
        self: settings.weights.self,
        peer: settings.weights.peer,
        superior: settings.weights.superior,
        student: settings.weights.student ?? 0,
      },
      configStatus: settings.scoringStatus,
      anonymizedFeedback,
      missingComponents: calc.missingComponents,
      status: calc.status,
      calculationCount: prevCount + 1,
      updatedAt: serverTimestamp(),
    };

    try {
      if (existingSnap.exists()) {
        await updateDoc(doc(db, 'evaluationResults', resultId), mutableFields);
      } else {
        await setDoc(doc(db, 'evaluationResults', resultId), {
          periodId: period.id,
          candidateId,
          ...mutableFields,
          isDemo: candidateEvals.some((e) => e.isDemo),
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `evaluationResults/${resultId}`);
    }

    if (calc.status === 'finalized') {
      finalized++;
      await createNotification({
        recipientId: candidateId,
        title: `Performance Result Published: ${period.title}`,
        titleAm: `የአፈጻጸም ውጤት ታትሟል: ${period.titleAm || period.title}`,
        message: `Your weighted evaluation result (${calc.finalScore.toFixed(1)}% - ${calc.category}) is now available with anonymized feedback.`,
        messageAm: `የተመጣጠነ የአፈጻጸም ውጤትዎ (${calc.finalScore.toFixed(1)}%) ከሚስጥራዊ ግብረመልስ ጋር ዝግጁ ሆኗል።`,
        type: 'result',
      });
    } else {
      incomplete++;
    }
  }

  await logAuditEvent({
    actorId: actor.uid,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'CALCULATE_WEIGHTED_RESULTS',
    resourceType: 'evaluationPeriods',
    resourceId: period.id,
    details: `Processed ${candidateIds.length} candidates (${finalized} finalized, ${incomplete} incomplete)`,
  });

  return { processed: candidateIds.length, finalized, incomplete };
}

// ---------------------------------------------------------------------------
// Notifications & Audit Logs
// ---------------------------------------------------------------------------
export async function fetchNotifications(user: UserProfile, isAdminAll = false): Promise<AppNotification[]> {
  try {
    const q =
      isAdminAll && user.role === 'admin'
        ? query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(100))
        : query(
            collection(db, 'notifications'),
            where('recipientId', '==', user.uid),
            limit(60)
          );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) }));
    return items.sort((a, b) => {
      const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
      const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
      return tb - ta;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'notifications');
  }
}

export async function createNotification(params: {
  recipientId: string;
  title: string;
  titleAm: string;
  message: string;
  messageAm: string;
  type: AppNotification['type'];
  recipientEmail?: string;
  recipientName?: string;
}): Promise<{ id: string; emailDispatched: boolean }> {
  const id = generateDocId('notif');
  let emailDispatched = false;
  if (params.recipientEmail) {
    const mailRes = await dispatchEmailNotificationApi({
      to: params.recipientEmail,
      subject: params.title,
      message: params.message,
      recipientName: params.recipientName,
      category: params.type,
    });
    emailDispatched = Boolean(mailRes.dispatched);
  }
  try {
    await setDoc(doc(db, 'notifications', id), {
      recipientId: sanitizeId(params.recipientId),
      title: clampString(params.title, 160),
      titleAm: clampString(params.titleAm, 200),
      message: clampString(params.message, 1000),
      messageAm: clampString(params.messageAm, 1000),
      type: params.type,
      isRead: false,
      emailDispatched,
      createdAt: serverTimestamp(),
    });
    return { id, emailDispatched };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notifications/${id}`);
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { isRead: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function fetchAuditLogsAdmin(): Promise<AuditLog[]> {
  try {
    const q = query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(120));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'auditLogs');
  }
}

// ---------------------------------------------------------------------------
// Explicit Admin-Triggered ASTU Demo Dataset Seeder (Clearly Tagged isDemo: true)
// ---------------------------------------------------------------------------
export async function seedAstuDemoData(actor: UserProfile): Promise<void> {
  // Helper: upsert safely respecting immutable createdAt on existing docs
  const safeSet = async (
    batch: ReturnType<typeof writeBatch>,
    colName: string,
    id: string,
    createData: Record<string, unknown>,
    updateData: Record<string, unknown>
  ) => {
    const ref = doc(db, colName, id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      batch.update(ref, updateData);
    } else {
      batch.set(ref, createData);
    }
  };

  try {
    // -------------------------------------------------------------------------
    // BATCH 1: Settings, Departments, Users, UserDirectory, Periods, Criteria
    // (Must commit BEFORE Forms/Assignments/Results so Firestore exists() rules pass!)
    // -------------------------------------------------------------------------
    const batch1 = writeBatch(db);
    const now1 = serverTimestamp();

    const settingsPayload = {
      ...DEFAULT_SYSTEM_SETTINGS,
      updatedBy: actor.fullName,
      updatedAt: now1,
    };
    await safeSet(batch1, 'systemSettings', 'default', settingsPayload, settingsPayload);

    const departments = [
      {
        id: 'demo_dept_soeec',
        code: 'SOEEC',
        name: 'School of Electrical Engineering & Computing',
        nameAm: 'የኤሌክትሪካል ምህንድስና እና ኮምፒውቲንግ ትምህርት ቤት',
        headId: 'demo_sup_1',
        headName: 'Dr. Bekele Tadesse',
        description: 'Computer Science & Engineering, Software Engineering, Electrical Power & Control.',
        status: 'active',
      },
      {
        id: 'demo_dept_somcme',
        code: 'SOMCME',
        name: 'School of Mechanical, Chemical & Materials Engineering',
        nameAm: 'የሜካኒካል፣ ኬሚካል እና ማቴሪያል ምህንድስና ትምህርት ቤት',
        headId: 'demo_sup_2',
        headName: 'Dr. Selamawit Girma',
        description: 'Mechanical Design, Manufacturing, Chemical Process, and Materials Engineering.',
        status: 'active',
      },
      {
        id: 'demo_dept_socea',
        code: 'SOCEA',
        name: 'School of Civil Engineering & Architecture',
        nameAm: 'የሲቪል ምህንድስና እና አርክቴክቸር ትምህርት ቤት',
        headId: 'demo_sup_2',
        headName: 'Dr. Selamawit Girma',
        description: 'Civil Engineering, Architecture, Water Resources, and Urban Planning.',
        status: 'active',
      },
      {
        id: 'demo_dept_hrd',
        code: 'HRD',
        name: 'Human Resources & Institutional Development',
        nameAm: 'የሰው ሀብት እና ተቋማዊ ልማት ዳይሬክቶሬት',
        headId: actor.uid,
        headName: actor.fullName,
        description: 'University-wide staffing, faculty performance review, and talent development.',
        status: 'active',
      },
    ];
    for (const d of departments) {
      const mutable = {
        code: d.code,
        name: d.name,
        nameAm: d.nameAm,
        headId: d.headId,
        headName: d.headName,
        description: d.description,
        status: d.status,
        updatedAt: now1,
      };
      await safeSet(
        batch1,
        'departments',
        d.id,
        { ...mutable, isDemo: true, createdAt: now1 },
        mutable
      );
    }

    const demoUsers = [
      {
        uid: 'demo_emp_1',
        employeeCode: 'ASTU-AC-104',
        fullName: 'Amanuel Tesfaye',
        email: 'amanuel.tesfaye@astu.edu.et',
        phone: '+251-911-240104',
        role: 'employee' as const,
        departmentId: 'demo_dept_soeec',
        departmentName: 'School of Electrical Engineering & Computing',
        jobTitle: 'Assistant Professor of Software Engineering',
        employmentDate: '2021-09-12',
      },
      {
        uid: 'demo_emp_2',
        employeeCode: 'ASTU-AC-209',
        fullName: 'Tigist Kebede',
        email: 'tigist.kebede@astu.edu.et',
        phone: '+251-912-330209',
        role: 'employee' as const,
        departmentId: 'demo_dept_somcme',
        departmentName: 'School of Mechanical, Chemical & Materials Engineering',
        jobTitle: 'Lecturer in Chemical Engineering',
        employmentDate: '2022-02-01',
      },
      {
        uid: 'demo_peer_1',
        employeeCode: 'ASTU-AC-118',
        fullName: 'Dawit Hailu',
        email: 'dawit.hailu@astu.edu.et',
        phone: '+251-913-410118',
        role: 'peer' as const,
        departmentId: 'demo_dept_soeec',
        departmentName: 'School of Electrical Engineering & Computing',
        jobTitle: 'Senior Lecturer in Computer Systems',
        employmentDate: '2020-10-05',
      },
      {
        uid: 'demo_sup_1',
        employeeCode: 'ASTU-LD-012',
        fullName: 'Dr. Bekele Tadesse',
        email: 'bekele.tadesse@astu.edu.et',
        phone: '+251-911-880012',
        role: 'superior' as const,
        departmentId: 'demo_dept_soeec',
        departmentName: 'School of Electrical Engineering & Computing',
        jobTitle: 'Dean, School of Electrical Engineering & Computing',
        employmentDate: '2018-09-01',
      },
      {
        uid: 'demo_sup_2',
        employeeCode: 'ASTU-LD-019',
        fullName: 'Dr. Selamawit Girma',
        email: 'selamawit.girma@astu.edu.et',
        phone: '+251-911-940019',
        role: 'superior' as const,
        departmentId: 'demo_dept_somcme',
        departmentName: 'School of Mechanical, Chemical & Materials Engineering',
        jobTitle: 'Associate Dean of Engineering Operations',
        employmentDate: '2019-03-15',
      },
      {
        uid: 'demo_student_1',
        employeeCode: 'ASTU-ST-4012',
        fullName: 'Biniyam Girma',
        email: 'biniyam.girma@astu.edu.et',
        phone: '+251-914-510412',
        role: 'student' as const,
        departmentId: 'demo_dept_soeec',
        departmentName: 'School of Electrical Engineering & Computing',
        jobTitle: '4th Year Software Engineering Student',
        employmentDate: '2023-09-15',
      },
    ];

    for (const u of demoUsers) {
      const userMutable = {
        employeeCode: u.employeeCode,
        fullName: u.fullName,
        email: u.email,
        phone: u.phone,
        role: u.role,
        departmentId: u.departmentId,
        departmentName: u.departmentName,
        jobTitle: u.jobTitle,
        employmentDate: u.employmentDate,
        status: 'active',
        preferredLanguage: 'en',
        updatedAt: now1,
      };
      await safeSet(
        batch1,
        'users',
        u.uid,
        { uid: u.uid, ...userMutable, isDemo: true, createdAt: now1 },
        userMutable
      );
      const dirMutable = {
        employeeCode: u.employeeCode,
        fullName: u.fullName,
        role: u.role,
        departmentId: u.departmentId,
        departmentName: u.departmentName,
        jobTitle: u.jobTitle,
        status: 'active',
        updatedAt: now1,
      };
      await safeSet(
        batch1,
        'userDirectory',
        u.uid,
        { uid: u.uid, ...dirMutable, isDemo: true },
        dirMutable
      );
    }

    const period2026Mutable = {
      title: '2026 Semester I Institutional Performance Review',
      titleAm: 'የ2026 ዓ.ም 1ኛ ሴሚስተር የተቋም አፈጻጸም ምዘና',
      academicYear: '2026/2027',
      startDate: '2026-10-01',
      endDate: '2026-12-30',
      status: 'active',
      enabledTypes: ['self', 'peer', 'superior', 'student'],
      scoringConfigStatus: 'provisional',
      updatedAt: now1,
    };
    await safeSet(
      batch1,
      'evaluationPeriods',
      'demo_period_2026_s1',
      { ...period2026Mutable, isDemo: true, createdAt: now1 },
      period2026Mutable
    );

    const period2025Mutable = {
      title: '2025 Semester II Annual Performance Cycle',
      titleAm: 'የ2025 ዓ.ም 2ኛ ሴሚስተር አመታዊ አፈጻጸም ምዘና',
      academicYear: '2025/2026',
      startDate: '2026-02-01',
      endDate: '2026-06-30',
      status: 'closed',
      enabledTypes: ['self', 'peer', 'superior'],
      scoringConfigStatus: 'approved',
      updatedAt: now1,
    };
    await safeSet(
      batch1,
      'evaluationPeriods',
      'demo_period_2025_s2',
      { ...period2025Mutable, isDemo: true, createdAt: now1 },
      period2025Mutable
    );

    const criteria = [
      {
        id: 'demo_crit_1',
        title: 'Teaching, Research & Technical Execution',
        titleAm: 'የማስተማር፣ ምርምር እና ቴክኒካዊ ስራ አፈጻጸም',
        description: 'Quality of course delivery, laboratory instruction, applied research output, or technical project execution.',
        descriptionAm: 'የትምህርት አሰጣጥ፣ የላቦራቶሪ መመሪያ፣ የተግባር ምርምር ውጤት እና የቴክኒክ ስራ ጥራት።',
        category: 'Core Competency',
        maxScore: 100,
        weight: 30,
        applicableTypes: ['self', 'peer', 'superior'],
      },
      {
        id: 'demo_crit_2',
        title: 'Collaboration & Institutional Collegiality',
        titleAm: 'የቡድን ስራ እና ተቋማዊ ትብብር',
        description: 'Constructive teamwork within schools, committee participation, and knowledge sharing across colleagues.',
        descriptionAm: 'በትምህርት ክፍሎች ውስጥ ገንቢ የቡድን ስራ፣ በኮሚቴዎች ተሳትፎ እና እውቀት ማጋራት።',
        category: 'Teamwork',
        maxScore: 100,
        weight: 20,
        applicableTypes: ['self', 'peer', 'superior'],
      },
      {
        id: 'demo_crit_3',
        title: 'Accountability, Timeliness & Ethics',
        titleAm: 'ተጠያቂነት፣ ሰዓት አክባሪነት እና ስነ-ምግባር',
        description: 'Adherence to university schedules, transparent reporting, academic integrity, and ethical conduct.',
        descriptionAm: 'የዩኒቨርሲቲ የጊዜ ሰሌዳን ማክበር፣ ግልጽ ሪፖርት ማቅረብ እና የሙያ ስነ-ምግባር መጠበቅ።',
        category: 'Professionalism',
        maxScore: 100,
        weight: 25,
        applicableTypes: ['self', 'peer', 'superior'],
      },
      {
        id: 'demo_crit_4',
        title: 'Innovation & Continuous Improvement',
        titleAm: 'ፈጠራ እና ቀጣይነት ያለው መሻሻል',
        description: 'Proactive problem solving, curriculum or workflow modernization, and community service impact.',
        descriptionAm: 'ችግር ፈቺነት፣ የስርዓተ-ትምህርት ወይም የስራ ሂደት ማሻሻያ እና የማህበረሰብ አገልግሎት።',
        category: 'Innovation',
        maxScore: 100,
        weight: 25,
        applicableTypes: ['self', 'peer', 'superior'],
      },
      {
        id: 'demo_crit_5',
        title: 'Course Delivery, Clarity & Lab Guidance',
        titleAm: 'የትምህርት አሰጣጥ ግልጽነት እና የላቦራቶሪ መመሪያ',
        description: 'Explains technical topics clearly, connects lectures to practical engineering labs, and supports student understanding.',
        descriptionAm: 'የትምህርት ርዕሶችን በግልጽ ያስረዳል እና ንድፈ-ሀሳብን ከተግባር ላቦራቶሪ ጋር ያገናኛል።',
        category: 'Student Evaluation',
        maxScore: 100,
        weight: 50,
        applicableTypes: ['student'],
      },
      {
        id: 'demo_crit_6',
        title: 'Fair Assessment, Punctuality & Student Advising',
        titleAm: 'ፍትሃዊ ምዘና፣ ሰዓት አክባሪነት እና የተማሪ ድጋፍ',
        description: 'Grades fairly with timely feedback, attends classes punctually, and remains approachable during office hours.',
        descriptionAm: 'ፈተናዎችን በፍትሃዊነት ይመዝናል፣ በሰዓቱ ይገኛል እና ተማሪዎችን ያማክራል።',
        category: 'Student Evaluation',
        maxScore: 100,
        weight: 50,
        applicableTypes: ['student'],
      },
    ];

    for (const c of criteria) {
      const mutable = {
        title: c.title,
        titleAm: c.titleAm,
        description: c.description,
        descriptionAm: c.descriptionAm,
        category: c.category,
        maxScore: c.maxScore,
        weight: c.weight,
        applicableTypes: c.applicableTypes,
        isActive: true,
        updatedAt: now1,
      };
      await safeSet(
        batch1,
        'evaluationCriteria',
        c.id,
        { ...mutable, isDemo: true, createdAt: now1 },
        mutable
      );
    }

    await batch1.commit();

    // -------------------------------------------------------------------------
    // BATCH 2: Evaluation Forms (evaluationPeriods now exist in Firestore!)
    // -------------------------------------------------------------------------
    const batch2 = writeBatch(db);
    const now2 = serverTimestamp();
    const staffCriteriaIds = ['demo_crit_1', 'demo_crit_2', 'demo_crit_3', 'demo_crit_4'];
    const studentCriteriaIds = ['demo_crit_5', 'demo_crit_6'];
    const forms = [
      {
        id: 'demo_form_self_2026',
        title: 'ASTU Employee Self-Evaluation Form (2026 S1)',
        titleAm: 'የአሳቴዩ ሰራተኞች የግል ምዘና ቅጽ (2026)',
        evaluationType: 'self' as const,
        criteriaIds: staffCriteriaIds,
        instructions: 'Rate your performance objectively from 0 to 100 per indicator and include supporting achievements.',
        instructionsAm: 'በእያንዳንዱ መስፈርት የግል አፈጻጸምዎን ከ0 እስከ 100 ይመዝኑና ማብራሪያ ያክሉ።',
      },
      {
        id: 'demo_form_peer_2026',
        title: 'ASTU Confidential Peer Evaluation Form (2026 S1)',
        titleAm: 'የአሳቴዩ ሚስጥራዊ የአቻ ምዘና ቅጽ (2026)',
        evaluationType: 'peer' as const,
        criteriaIds: staffCriteriaIds,
        instructions: 'Provide fair, constructive peer ratings. Your identity will remain strictly confidential from the candidate.',
        instructionsAm: 'ፍትሃዊ እና ገንቢ የአቻ ምዘና ይስጡ። ማንነትዎ ለተመዛኙ በሚስጥር ይጠበቃል።',
      },
      {
        id: 'demo_form_sup_2026',
        title: 'ASTU Superior Managerial Assessment Form (2026 S1)',
        titleAm: 'የአሳቴዩ የቅርብ ኃላፊ አፈጻጸም ምዘና ቅጽ (2026)',
        evaluationType: 'superior' as const,
        criteriaIds: staffCriteriaIds,
        instructions: 'Assess alignment with departmental KPIs and provide actionable development recommendations.',
        instructionsAm: 'ከትምህርት ክፍሉ ግቦች ጋር ያለውን አፈጻጸም ይገምግሙና የማሻሻያ ምክረ ሀሳብ ይስጡ።',
      },
      {
        id: 'demo_form_student_2026',
        title: 'ASTU Student Evaluation of Employee Form (2026 S1)',
        titleAm: 'የአሳቴዩ የተማሪዎች የሰራተኛ ምዘና ቅጽ (2026)',
        evaluationType: 'student' as const,
        criteriaIds: studentCriteriaIds,
        instructions: 'Evaluate your assigned instructor or employee objectively. Your student identity is strictly protected.',
        instructionsAm: 'የተመደበልዎትን መምህር ወይም ሰራተኛ በፍትሃዊነት ይመዝኑ። ማንነትዎ በሚስጥር ይጠበቃል።',
      },
    ];
    for (const f of forms) {
      const mutable = {
        title: f.title,
        titleAm: f.titleAm,
        evaluationType: f.evaluationType,
        periodId: 'demo_period_2026_s1',
        criteriaIds: f.criteriaIds,
        instructions: f.instructions,
        instructionsAm: f.instructionsAm,
        status: 'published',
        updatedAt: now2,
      };
      await safeSet(
        batch2,
        'evaluationForms',
        f.id,
        { ...mutable, isDemo: true, createdAt: now2 },
        mutable
      );
    }

    await batch2.commit();

    // -------------------------------------------------------------------------
    // BATCH 3: Evaluator Assignments (Periods & Forms now exist in Firestore!)
    // -------------------------------------------------------------------------
    const batch3 = writeBatch(db);
    const now3 = serverTimestamp();
    const assignments = [
      {
        id: 'demo_period_2026_s1_self_demo_emp_1_demo_emp_1',
        periodId: 'demo_period_2026_s1',
        formId: 'demo_form_self_2026',
        candidateId: 'demo_emp_1',
        candidateName: 'Amanuel Tesfaye',
        candidateDepartmentId: 'demo_dept_soeec',
        candidateDepartmentName: 'School of Electrical Engineering & Computing',
        evaluatorId: 'demo_emp_1',
        evaluatorName: 'Amanuel Tesfaye',
        evaluationType: 'self' as const,
        status: 'completed' as const,
        dueDate: '2026-12-20',
      },
      {
        id: 'demo_period_2026_s1_peer_demo_emp_1_demo_peer_1',
        periodId: 'demo_period_2026_s1',
        formId: 'demo_form_peer_2026',
        candidateId: 'demo_emp_1',
        candidateName: 'Amanuel Tesfaye',
        candidateDepartmentId: 'demo_dept_soeec',
        candidateDepartmentName: 'School of Electrical Engineering & Computing',
        evaluatorId: 'demo_peer_1',
        evaluatorName: 'Dawit Hailu',
        evaluationType: 'peer' as const,
        status: 'completed' as const,
        dueDate: '2026-12-22',
      },
      {
        id: 'demo_period_2026_s1_superior_demo_emp_1_demo_sup_1',
        periodId: 'demo_period_2026_s1',
        formId: 'demo_form_sup_2026',
        candidateId: 'demo_emp_1',
        candidateName: 'Amanuel Tesfaye',
        candidateDepartmentId: 'demo_dept_soeec',
        candidateDepartmentName: 'School of Electrical Engineering & Computing',
        evaluatorId: 'demo_sup_1',
        evaluatorName: 'Dr. Bekele Tadesse',
        evaluationType: 'superior' as const,
        status: 'completed' as const,
        dueDate: '2026-12-28',
      },
      {
        id: sanitizeId(`demo_period_2026_s1_self_${actor.uid}_${actor.uid}`),
        periodId: 'demo_period_2026_s1',
        formId: 'demo_form_self_2026',
        candidateId: actor.uid,
        candidateName: actor.fullName,
        candidateDepartmentId: actor.departmentId || 'demo_dept_hrd',
        candidateDepartmentName: actor.departmentName || 'Human Resources & Institutional Development',
        evaluatorId: actor.uid,
        evaluatorName: actor.fullName,
        evaluationType: 'self' as const,
        status: 'pending' as const,
        dueDate: '2026-12-24',
      },
      {
        id: sanitizeId(`demo_period_2026_s1_peer_demo_emp_2_${actor.uid}`),
        periodId: 'demo_period_2026_s1',
        formId: 'demo_form_peer_2026',
        candidateId: 'demo_emp_2',
        candidateName: 'Tigist Kebede',
        candidateDepartmentId: 'demo_dept_somcme',
        candidateDepartmentName: 'School of Mechanical, Chemical & Materials Engineering',
        evaluatorId: actor.uid,
        evaluatorName: actor.fullName,
        evaluationType: 'peer' as const,
        status: 'pending' as const,
        dueDate: '2026-12-26',
      },
      {
        id: sanitizeId(`demo_period_2026_s1_superior_demo_emp_2_${actor.uid}`),
        periodId: 'demo_period_2026_s1',
        formId: 'demo_form_sup_2026',
        candidateId: 'demo_emp_2',
        candidateName: 'Tigist Kebede',
        candidateDepartmentId: 'demo_dept_somcme',
        candidateDepartmentName: 'School of Mechanical, Chemical & Materials Engineering',
        evaluatorId: actor.uid,
        evaluatorName: actor.fullName,
        evaluationType: 'superior' as const,
        status: 'pending' as const,
        dueDate: '2026-12-28',
      },
      {
        id: 'demo_period_2026_s1_student_demo_emp_1_demo_student_1',
        periodId: 'demo_period_2026_s1',
        formId: 'demo_form_student_2026',
        candidateId: 'demo_emp_1',
        candidateName: 'Amanuel Tesfaye',
        candidateDepartmentId: 'demo_dept_soeec',
        candidateDepartmentName: 'School of Electrical Engineering & Computing',
        evaluatorId: 'demo_student_1',
        evaluatorName: 'Biniyam Girma',
        evaluationType: 'student' as const,
        status: 'pending' as const,
        dueDate: '2026-12-26',
      },
    ];

    for (const a of assignments) {
      const mutable = {
        formId: a.formId,
        candidateName: a.candidateName,
        candidateDepartmentId: a.candidateDepartmentId,
        candidateDepartmentName: a.candidateDepartmentName,
        evaluatorName: a.evaluatorName,
        status: a.status,
        dueDate: a.dueDate,
        updatedAt: now3,
      };
      await safeSet(
        batch3,
        'evaluatorAssignments',
        a.id,
        {
          periodId: a.periodId,
          candidateId: a.candidateId,
          evaluatorId: a.evaluatorId,
          evaluationType: a.evaluationType,
          ...mutable,
          isDemo: true,
          createdAt: now3,
        },
        mutable
      );
    }

    await batch3.commit();

    // -------------------------------------------------------------------------
    // BATCH 4: Evaluations & Pre-Calculated Results
    // -------------------------------------------------------------------------
    const batch4 = writeBatch(db);
    const now4 = serverTimestamp();
    const submittedIso = new Date().toISOString();

    const demoEvals = [
      {
        id: 'demo_period_2026_s1_self_demo_emp_1_demo_emp_1',
        periodId: 'demo_period_2026_s1',
        assignmentId: 'demo_period_2026_s1_self_demo_emp_1_demo_emp_1',
        formId: 'demo_form_self_2026',
        candidateId: 'demo_emp_1',
        evaluatorId: 'demo_emp_1',
        departmentId: 'demo_dept_soeec',
        evaluationType: 'self',
        ratings: { demo_crit_1: 92, demo_crit_2: 88, demo_crit_3: 90, demo_crit_4: 90 },
        totalScore: 90,
        comments: 'Delivered two core undergraduate courses, modernized the embedded systems lab syllabus, and co-authored an IEEE conference paper.',
        recommendations: 'Requesting additional cloud compute allocation for senior design capstones.',
      },
      {
        id: 'demo_period_2026_s1_peer_demo_emp_1_demo_peer_1',
        periodId: 'demo_period_2026_s1',
        assignmentId: 'demo_period_2026_s1_peer_demo_emp_1_demo_peer_1',
        formId: 'demo_form_peer_2026',
        candidateId: 'demo_emp_1',
        evaluatorId: 'demo_peer_1',
        departmentId: 'demo_dept_soeec',
        evaluationType: 'peer',
        ratings: { demo_crit_1: 88, demo_crit_2: 86, demo_crit_3: 85, demo_crit_4: 85 },
        totalScore: 86,
        comments: 'Consistently collaborative on accreditation review committees and generous with mentoring junior lab assistants.',
        recommendations: 'Continue cross-department seminar series on applied machine learning.',
      },
      {
        id: 'demo_period_2026_s1_superior_demo_emp_1_demo_sup_1',
        periodId: 'demo_period_2026_s1',
        assignmentId: 'demo_period_2026_s1_superior_demo_emp_1_demo_sup_1',
        formId: 'demo_form_sup_2026',
        candidateId: 'demo_emp_1',
        evaluatorId: 'demo_sup_1',
        departmentId: 'demo_dept_soeec',
        evaluationType: 'superior',
        ratings: { demo_crit_1: 94, demo_crit_2: 90, demo_crit_3: 92, demo_crit_4: 91 },
        totalScore: 92,
        comments: 'Exemplary academic execution, punctual grade submission, and measurable improvements in student capstone quality.',
        recommendations: 'Recommended for lead coordination of the 2027 Industry-University Innovation Track.',
      },
    ];

    for (const ev of demoEvals) {
      const mutable = {
        ratings: ev.ratings,
        totalScore: ev.totalScore,
        comments: ev.comments,
        recommendations: ev.recommendations,
        status: 'submitted',
        submittedAt: submittedIso,
        updatedAt: now4,
      };
      await safeSet(
        batch4,
        'evaluations',
        ev.id,
        {
          periodId: ev.periodId,
          assignmentId: ev.assignmentId,
          formId: ev.formId,
          candidateId: ev.candidateId,
          evaluatorId: ev.evaluatorId,
          departmentId: ev.departmentId,
          evaluationType: ev.evaluationType,
          ...mutable,
          isDemo: true,
          createdAt: now4,
        },
        mutable
      );
    }

    const demoResults = [
      {
        id: 'demo_period_2026_s1_demo_emp_1',
        periodId: 'demo_period_2026_s1',
        candidateId: 'demo_emp_1',
        mutable: {
          periodTitle: '2026 Semester I Institutional Performance Review',
          candidateName: 'Amanuel Tesfaye',
          departmentId: 'demo_dept_soeec',
          departmentName: 'School of Electrical Engineering & Computing',
          selfScore: 90,
          peerScore: 86,
          superiorScore: 92,
          studentScore: -1,
          finalScore: 90.6,
          category: 'Outstanding',
          weightsSnapshot: { self: 10, peer: 20, superior: 70, student: 0 },
          configStatus: 'provisional',
          anonymizedFeedback: [
            {
              type: 'peer',
              comment: 'Consistently collaborative on accreditation review committees and generous with mentoring junior lab assistants.',
              recommendation: 'Continue cross-department seminar series on applied machine learning.',
            },
            {
              type: 'superior',
              comment: 'Exemplary academic execution, punctual grade submission, and measurable improvements in student capstone quality.',
              recommendation: 'Recommended for lead coordination of the 2027 Industry-University Innovation Track.',
            },
          ],
          missingComponents: [],
          status: 'finalized',
          calculationCount: 1,
          updatedAt: now4,
        },
      },
      {
        id: 'demo_period_2025_s2_demo_emp_1',
        periodId: 'demo_period_2025_s2',
        candidateId: 'demo_emp_1',
        mutable: {
          periodTitle: '2025 Semester II Annual Performance Cycle',
          candidateName: 'Amanuel Tesfaye',
          departmentId: 'demo_dept_soeec',
          departmentName: 'School of Electrical Engineering & Computing',
          selfScore: 86,
          peerScore: 83,
          superiorScore: 87,
          studentScore: -1,
          finalScore: 86.1,
          category: 'Very Good',
          weightsSnapshot: { self: 10, peer: 20, superior: 70, student: 0 },
          configStatus: 'approved',
          anonymizedFeedback: [
            {
              type: 'peer',
              comment: 'Strong technical rigor and responsive peer code reviews during curriculum updates.',
            },
            {
              type: 'superior',
              comment: 'Met all departmental research and instructional milestones ahead of schedule.',
            },
          ],
          missingComponents: [],
          status: 'finalized',
          calculationCount: 1,
          updatedAt: now4,
        },
      },
      {
        id: 'demo_period_2025_s2_demo_emp_2',
        periodId: 'demo_period_2025_s2',
        candidateId: 'demo_emp_2',
        mutable: {
          periodTitle: '2025 Semester II Annual Performance Cycle',
          candidateName: 'Tigist Kebede',
          departmentId: 'demo_dept_somcme',
          departmentName: 'School of Mechanical, Chemical & Materials Engineering',
          selfScore: 82,
          peerScore: 80,
          superiorScore: 78,
          studentScore: -1,
          finalScore: 78.8,
          category: 'Good',
          weightsSnapshot: { self: 10, peer: 20, superior: 70, student: 0 },
          configStatus: 'approved',
          anonymizedFeedback: [
            {
              type: 'peer',
              comment: 'Well-prepared laboratory protocols and helpful collaboration during safety audits.',
            },
            {
              type: 'superior',
              comment: 'Solid teaching evaluations; encouraged to expand collaborative grant proposals.',
            },
          ],
          missingComponents: [],
          status: 'finalized',
          calculationCount: 1,
          updatedAt: now4,
        },
      },
      {
        id: sanitizeId(`demo_period_2025_s2_${actor.uid}`),
        periodId: 'demo_period_2025_s2',
        candidateId: actor.uid,
        mutable: {
          periodTitle: '2025 Semester II Annual Performance Cycle',
          candidateName: actor.fullName,
          departmentId: actor.departmentId || 'demo_dept_hrd',
          departmentName: actor.departmentName || 'Human Resources & Institutional Development',
          selfScore: 88,
          peerScore: 85,
          superiorScore: 89,
          studentScore: -1,
          finalScore: 88.1,
          category: 'Very Good',
          weightsSnapshot: { self: 10, peer: 20, superior: 70, student: 0 },
          configStatus: 'approved',
          anonymizedFeedback: [
            {
              type: 'peer',
              comment: 'Clear communication across administrative units and reliable follow-through on policy deadlines.',
            },
            {
              type: 'superior',
              comment: 'Strong leadership in modernizing institutional evaluation workflows and stakeholder alignment.',
              recommendation: 'Lead university-wide digital training workshops for incoming department heads.',
            },
          ],
          missingComponents: [],
          status: 'finalized',
          calculationCount: 1,
          updatedAt: now4,
        },
      },
    ];

    for (const r of demoResults) {
      await safeSet(
        batch4,
        'evaluationResults',
        r.id,
        {
          periodId: r.periodId,
          candidateId: r.candidateId,
          ...r.mutable,
          isDemo: true,
          createdAt: now4,
        },
        r.mutable
      );
    }

    await batch4.commit();

    await createNotification({
      recipientId: actor.uid,
      title: '2026 Semester I Evaluation Cycle Active',
      titleAm: 'የ2026 1ኛ ሴሚስተር የምዘና ጊዜ ተከፍቷል',
      message: 'ASTU demo dataset initialized. Departments, forms, and pending Self, Peer, Superior, and Student evaluations are ready.',
      messageAm: 'የአሳቴዩ ናሙና መረጃ ተጭኗል። የትምህርት ክፍሎች እና ምዘናዎች ለመሙላት ዝግጁ ናቸው።',
      type: 'period',
    });
    await logAuditEvent({
      actorId: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'LOAD_DEMO_DATASET',
      resourceType: 'system',
      resourceId: 'demo_seed',
      details: 'Loaded clearly-tagged ASTU demo dataset (isDemo: true)',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'demo_seed_batch');
  }
}

export async function purgeDemoDataAdmin(actor: UserProfile): Promise<number> {
  const collectionsToClean = [
    'departments',
    'users',
    'userDirectory',
    'evaluationPeriods',
    'evaluationCriteria',
    'evaluationForms',
    'evaluatorAssignments',
    'evaluations',
    'evaluationResults',
  ] as const;

  let removed = 0;
  try {
    for (const colName of collectionsToClean) {
      const snap = await getDocs(query(collection(db, colName), where('isDemo', '==', true), limit(200)));
      if (snap.empty) continue;
      const batch = writeBatch(db);
      for (const d of snap.docs) {
        // Never delete the signed-in admin's own profile even if somehow flagged
        if ((colName === 'users' || colName === 'userDirectory') && d.id === actor.uid) continue;
        batch.delete(d.ref);
        removed++;
      }
      await batch.commit();
    }
    await logAuditEvent({
      actorId: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'PURGE_DEMO_DATASET',
      resourceType: 'system',
      resourceId: 'demo_purge',
      details: `Removed ${removed} demo records while preserving production records`,
    });
    return removed;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'demo_purge');
  }
}
