import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { EvaluationResult } from '../types/epes';

export function exportIndividualResultPdf(result: EvaluationResult, institutionName: string): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  // Header Banner
  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(institutionName, 14, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('Employee Performance Evaluation Report (Confidential — Anonymized Feedback)', 14, 22);

  // Metadata
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text(`Employee: ${result.candidateName}`, 14, 44);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Department: ${result.departmentName}`, 14, 51);
  doc.text(`Evaluation Period: ${result.periodTitle}`, 14, 58);
  doc.text(
    `Scoring Configuration: ${result.configStatus === 'approved' ? 'Institutionally Approved' : 'Provisional Defaults'}`,
    14,
    65
  );
  doc.text(`Generated: ${new Date().toLocaleDateString()}`, 145, 44);

  // Score Breakdown Table
  const selfW = result.weightsSnapshot.self;
  const peerW = result.weightsSnapshot.peer;
  const supW = result.weightsSnapshot.superior;
  const studentW = result.weightsSnapshot.student ?? 0;
  const studentScore = result.studentScore ?? -1;

  const breakdownRows: string[][] = [
    [
      'Self-Evaluation',
      result.selfScore >= 0 ? result.selfScore.toFixed(2) : 'Pending',
      `${selfW}%`,
      result.selfScore >= 0 ? ((result.selfScore * selfW) / 100).toFixed(2) : '0.00',
    ],
    [
      'Peer Evaluation (Confidential Average)',
      result.peerScore >= 0 ? result.peerScore.toFixed(2) : 'Pending',
      `${peerW}%`,
      result.peerScore >= 0 ? ((result.peerScore * peerW) / 100).toFixed(2) : '0.00',
    ],
    [
      'Superior Assessment',
      result.superiorScore >= 0 ? result.superiorScore.toFixed(2) : 'Pending',
      `${supW}%`,
      result.superiorScore >= 0 ? ((result.superiorScore * supW) / 100).toFixed(2) : '0.00',
    ],
  ];

  if (studentW > 0 || studentScore >= 0) {
    breakdownRows.push([
      'Student Evaluation (Confidential Average)',
      studentScore >= 0 ? studentScore.toFixed(2) : 'Pending',
      `${studentW}%`,
      studentScore >= 0 ? ((studentScore * studentW) / 100).toFixed(2) : '0.00',
    ]);
  }

  breakdownRows.push([
    'FINAL WEIGHTED SCORE',
    '',
    '100%',
    `${result.finalScore.toFixed(2)} — ${result.category}`,
  ]);

  autoTable(doc, {
    startY: 74,
    head: [['Component', 'Raw Score (/100)', 'Configured Weight', 'Weighted Contribution']],
    body: breakdownRows,
    headStyles: { fillColor: [11, 31, 58], textColor: 255 },
    styles: { fontSize: 9.5, cellPadding: 3.5 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 130;

  // Anonymized Feedback Section
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Anonymized Feedback & Development Recommendations', 14, finalY + 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);

  if (result.anonymizedFeedback.length === 0) {
    doc.text('No written feedback comments recorded for this period.', 14, finalY + 22);
  } else {
    autoTable(doc, {
      startY: finalY + 19,
      head: [['Source (Identity Protected)', 'Feedback Comment', 'Recommendation']],
      body: result.anonymizedFeedback.map((f) => [
        f.type === 'peer'
          ? 'Peer Reviewer (Confidential)'
          : f.type === 'student'
            ? 'Student Evaluator (Confidential)'
            : 'Superior Reviewer (Confidential)',
        f.comment,
        f.recommendation || '—',
      ]),
      headStyles: { fillColor: [29, 78, 216], textColor: 255 },
      styles: { fontSize: 9, cellPadding: 3 },
      columnStyles: { 0: { cellWidth: 46 }, 1: { cellWidth: 75 }, 2: { cellWidth: 61 } },
    });
  }

  doc.save(`ASTU_EPES_${result.candidateName.replace(/\s+/g, '_')}_${result.periodId}.pdf`);
}

export function exportSummaryReportPdf(
  results: EvaluationResult[],
  title: string,
  institutionName: string
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, 297, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(institutionName, 14, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`${title} · Generated ${new Date().toLocaleDateString()}`, 14, 20);

  autoTable(doc, {
    startY: 34,
    head: [
      [
        'Employee',
        'Department',
        'Evaluation Period',
        'Self',
        'Peer',
        'Superior',
        'Student',
        'Final Score',
        'Category',
        'Status',
      ],
    ],
    body: results.map((r) => [
      r.candidateName,
      r.departmentName,
      r.periodTitle,
      r.selfScore >= 0 ? r.selfScore.toFixed(1) : '—',
      r.peerScore >= 0 ? r.peerScore.toFixed(1) : '—',
      r.superiorScore >= 0 ? r.superiorScore.toFixed(1) : '—',
      (r.studentScore ?? -1) >= 0 ? (r.studentScore as number).toFixed(1) : '—',
      r.finalScore.toFixed(2),
      r.category,
      r.status,
    ]),
    headStyles: { fillColor: [11, 31, 58], textColor: 255 },
    styles: { fontSize: 8.5, cellPadding: 2.8 },
  });

  doc.save(`ASTU_EPES_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportSummaryReportExcel(results: EvaluationResult[], sheetName = 'ASTU_EPES_Report'): void {
  const rows = results.map((r) => ({
    Employee: r.candidateName,
    Department: r.departmentName,
    Period: r.periodTitle,
    SelfScore: r.selfScore >= 0 ? r.selfScore : null,
    PeerScore: r.peerScore >= 0 ? r.peerScore : null,
    SuperiorScore: r.superiorScore >= 0 ? r.superiorScore : null,
    StudentScore: (r.studentScore ?? -1) >= 0 ? r.studentScore : null,
    Weights: `${r.weightsSnapshot.self}/${r.weightsSnapshot.peer}/${r.weightsSnapshot.superior}/${r.weightsSnapshot.student ?? 0}`,
    FinalScore: r.finalScore,
    Category: r.category,
    Configuration: r.configStatus,
    Status: r.status,
    RecordType: r.isDemo ? 'Demo' : 'Production',
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, `ASTU_EPES_Analytics_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
