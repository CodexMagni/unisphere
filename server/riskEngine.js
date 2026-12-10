import { query } from './db.js';
import { queueEmail } from './mailer.js';
import { notify, emitTo, audit, newId } from './services.js';

export async function evaluateStudentRisk(studentId) {
  try {
    // 1. Fetch student info
    const studentRows = await query('SELECT * FROM users WHERE id = $1', [studentId]);
    if (studentRows.length === 0) return null;
    const student = studentRows[0];

    // 2. Fetch all grades for student
    const grades = await query(
      `SELECT g.mark, a.title, a.weight, a.total_marks
       FROM grades g
       JOIN assessments a ON g.assessment_id = a.id
       WHERE g.student_id = $1`,
      [studentId]
    );

    // 3. Fetch attendance
    const attendanceRecords = await query(
      'SELECT attended, total, percentage FROM attendance WHERE student_id = $1',
      [studentId]
    );

    const triggers = [];
    let isHighRisk = false;
    let isMediumRisk = false;

    // Evaluate grades
    if (grades.length > 0) {
      const avgMark = grades.reduce((sum, g) => sum + Number(g.mark), 0) / grades.length;
      const failedCount = grades.filter(g => Number(g.mark) < 50).length;

      if (avgMark < 40) {
        triggers.push(`Critical assessment average: ${avgMark.toFixed(1)}% (Pass mark is 50%)`);
        isHighRisk = true;
      } else if (avgMark < 50) {
        triggers.push(`Low assessment average: ${avgMark.toFixed(1)}% (Below 50% threshold)`);
        isMediumRisk = true;
      }

      if (failedCount >= 2) {
        triggers.push(`${failedCount} failed assessments recorded`);
        isHighRisk = true;
      } else if (failedCount === 1) {
        triggers.push('1 failed assessment recorded');
        isMediumRisk = true;
      }
    }

    // Evaluate attendance
    if (attendanceRecords.length > 0) {
      const avgAttendance = attendanceRecords.reduce((sum, a) => sum + Number(a.percentage), 0) / attendanceRecords.length;
      if (avgAttendance < 60) {
        triggers.push(`Severe attendance deficiency: ${avgAttendance.toFixed(1)}% (Threshold: 75%)`);
        isHighRisk = true;
      } else if (avgAttendance < 75) {
        triggers.push(`Attendance concern: ${avgAttendance.toFixed(1)}% (Threshold: 75%)`);
        isMediumRisk = true;
      }
    }

    // If no triggers, student is healthy
    if (triggers.length === 0) {
      return { status: 'healthy', studentId };
    }

    const priority = isHighRisk ? 'high' : 'medium';
    const status = isHighRisk ? 'high' : 'review';

    const followUp = new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0];
    const triggersJson = JSON.stringify(triggers);

    // Check if an existing case is already active
    const existingCases = await query('SELECT * FROM risk_cases WHERE student_id = $1', [studentId]);

    let caseId;
    let changed = true;
    let assignedTo;
    if (existingCases.length > 0) {
      const existing = existingCases[0];
      caseId = existing.id;
      assignedTo = existing.assigned_to;
      const oldTriggers = typeof existing.triggers === 'string' ? existing.triggers : JSON.stringify(existing.triggers || []);
      changed = existing.priority !== priority || oldTriggers !== triggersJson;
      if (!changed) return { caseId, studentId, priority, status, triggers, unchanged: true };
      await query(
        `UPDATE risk_cases SET status = $1, priority = $2, triggers = $3, next_follow_up = $4 WHERE id = $5`,
        [status, priority, triggersJson, followUp, caseId]
      );
    } else {
      // Assign to the success officer with the fewest open cases.
      const officers = await query(
        `SELECT u.id, COUNT(rc.id) AS open_cases FROM users u
         LEFT JOIN risk_cases rc ON rc.assigned_to = u.id AND rc.status <> 'resolved'
         WHERE u.role = 'success_officer' AND COALESCE(u.status, 'active') = 'active'
         GROUP BY u.id ORDER BY open_cases ASC, u.id ASC LIMIT 1`
      );
      assignedTo = officers[0]?.id || null;
      caseId = newId('rc_');
      await query(
        `INSERT INTO risk_cases (id, student_id, status, priority, triggers, created_at, assigned_to, interventions, next_follow_up)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [caseId, studentId, status, priority, triggersJson, new Date().toISOString().split('T')[0], assignedTo, '[]', followUp]
      );
      await audit(null, 'risk_case.created', 'risk_case', caseId, { studentId, priority });
    }

    // Notify support staff (assigned officer, or all officers if unassigned) and the student.
    const officerIds = assignedTo ? [assignedTo]
      : (await query(`SELECT id FROM users WHERE role = 'success_officer'`)).map(r => r.id);
    for (const officerId of officerIds) {
      await notify(officerId, {
        type: 'danger',
        title: `Early Warning: ${student.name} flagged (${priority.toUpperCase()})`,
        body: `Triggers: ${triggers.join('; ')}`,
      });
    }
    await notify(studentId, {
      type: 'warning',
      title: 'Academic Advisory Alert',
      body: 'Your academic profile has been flagged for support review. Please schedule a consultation with Student Success.',
    });

    const studentAddress = student.personal_email || student.email;
    await queueEmail({
      to: studentAddress,
      toName: student.name,
      subject: 'UniSphere: Academic Support Advisory',
      template: 'at_risk_alert',
      userId: studentId,
      idempotencyKey: `risk:${caseId}:${priority}:${triggersJson.length}:${new Date().toISOString().slice(0, 10)}`,
      text: `Dear ${student.name},

Our early warning system noticed some academic indicators that may need attention:
- ${triggers.join('\n- ')}

A Student Success officer will be in touch. You can also message Student Success from your student portal.

Kind regards,
UniSphere Student Success Team`,
    });

    emitTo(['role:success_officer', 'role:admin', studentId], 'risk_case_updated', { caseId, studentId, priority, status, triggers });

    return { caseId, studentId, priority, status, triggers };
  } catch (error) {
    console.error('Error evaluating student risk:', error);
    return null;
  }
}

