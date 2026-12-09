const db = require('../config/db');

function round2(n) {
    return Math.round(Number(n) * 100) / 100;
}

// Grades ONE unfinished attempt using the answers saved so far
async function submitSavedAnswers(connection, attempt) {
    const [qRows] = await connection.query(
        `SELECT question_id, question_type, correct_option, marks
         FROM classroom_questions
         WHERE assignment_id = ?`,
        [attempt.assignment_id]
    );
    const [ansRows] = await connection.query(
        `SELECT question_id, selected_option
         FROM classroom_answers
         WHERE attempt_id = ?`,
        [attempt.attempt_id]
    );
    const ansMap = new Map(ansRows.map((a) => [a.question_id, a.selected_option]));

    let mcScore = 0;
    let hasWritten = false;

    for (const q of qRows) {
        if (q.question_type === 'mc') {
            const picked = ansMap.get(q.question_id) || null;
            const correct = picked !== null && picked === q.correct_option;
            const awarded = correct ? Number(q.marks) : 0;
            mcScore = round2(mcScore + awarded);

            await connection.query(
                `INSERT INTO classroom_answers (attempt_id, question_id, school_id, selected_option, is_correct, marks_awarded)
                 VALUES (?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE is_correct = VALUES(is_correct), marks_awarded = VALUES(marks_awarded)`,
                [attempt.attempt_id, q.question_id, attempt.school_id, picked, correct ? 1 : 0, awarded]
            );
        } else {
            hasWritten = true;
        }
    }

    // status = 'in_progress' makes sure a student's own submit and this one never both count
    const [updated] = await connection.query(
        `UPDATE classroom_attempts
         SET status = 'submitted', submitted_at = NOW(),
             mc_score = ?, total_score = ?, written_graded = ?
         WHERE attempt_id = ? AND school_id = ? AND status = 'in_progress'`,
        [mcScore, mcScore, hasWritten ? 0 : 1, attempt.attempt_id, attempt.school_id]
    );

    return updated.affectedRows === 1;
}

// Finds unfinished attempts whose deadline has passed, and submits them.
// Options: schoolId, assignmentId, studentId (all optional, to narrow the search)
async function autoSubmitExpired({ schoolId, assignmentId, studentId } = {}) {
    try {
        const where = [
            `cat.status = 'in_progress'`,
            `GREATEST(ca.due_at, COALESCE(cr.reopen_until, ca.due_at)) < UTC_TIMESTAMP()`
        ];
        const params = [];

        if (schoolId) { where.push('cat.school_id = ?'); params.push(schoolId); }
        if (assignmentId) { where.push('cat.assignment_id = ?'); params.push(assignmentId); }
        if (studentId) { where.push('cat.student_id = ?'); params.push(studentId); }

        const [expired] = await db.query(
            `SELECT cat.attempt_id, cat.assignment_id, cat.school_id
             FROM classroom_attempts cat
             JOIN classroom_assignments ca
               ON ca.assignment_id = cat.assignment_id AND ca.school_id = cat.school_id
             LEFT JOIN classroom_reopens cr
               ON cr.assignment_id = cat.assignment_id
              AND cr.school_id = cat.school_id
              AND cr.student_id = cat.student_id
             WHERE ${where.join(' AND ')}
             LIMIT 500`,
            params
        );

        for (const attempt of expired) {
            const connection = await db.getConnection();
            try {
                await connection.beginTransaction();
                const done = await submitSavedAnswers(connection, attempt);
                if (done) {
                    await connection.commit();
                } else {
                    await connection.rollback();
                }
            } catch (err) {
                await connection.rollback();
                console.error('Auto-submit error:', err.message);
            } finally {
                connection.release();
            }
        }

        return expired.length;
    } catch (error) {
        console.error('Auto-submit sweep error:', error.message);
        return 0;
    }
}

module.exports = { autoSubmitExpired };