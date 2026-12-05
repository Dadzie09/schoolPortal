const express = require('express');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

// Attendance taking is for teachers
router.use(requireAuth);
router.use(requireRole('teacher'));

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(value) {
    if (typeof value !== 'string' || !DATE_RE.test(value)) {
        return false;
    }
    const parsed = new Date(value + 'T00:00:00Z');
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

async function isAssignedToClass(schoolId, teacherId, classId) {
    const [rows] = await db.query(
        `SELECT assignment_id FROM teacher_assignments
         WHERE school_id = ? AND teacher_id = ? AND class_id = ?
         LIMIT 1`,
        [schoolId, teacherId, classId]
    );
    return rows.length > 0;
}


// DISTINCT CLASSES ASSIGNED TO THIS TEACHER
router.get('/classes', async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT DISTINCT c.class_id, c.class_name, c.sort_order
             FROM teacher_assignments ta
             JOIN classes c ON c.class_id = ta.class_id AND c.school_id = ta.school_id
             WHERE ta.school_id = ? AND ta.teacher_id = ?
             ORDER BY c.sort_order, c.class_id`,
            [req.user.schoolId, req.user.userId]
        );

        res.json({ classes: rows });

    } catch (error) {
        console.error('List attendance classes error:', error.message);
        res.status(500).json({ message: 'Could not load your classes.' });
    }
});


// STUDENTS IN A CLASS WITH THEIR ATTENDANCE FOR A GIVEN DATE
router.get('/', async (req, res) => {
    const classId = Number(req.query.classId);
    const date = req.query.date;

    if (!Number.isInteger(classId) || classId < 1) {
        return res.status(400).json({ message: 'Choose a class.' });
    }

    if (!isValidDate(date)) {
        return res.status(400).json({ message: 'Choose a valid date.' });
    }

    try {
        if (!(await isAssignedToClass(req.user.schoolId, req.user.userId, classId))) {
            return res.status(403).json({ message: 'You are not assigned to that class.' });
        }

        const [students] = await db.query(
            `SELECT student_id, student_name, section
             FROM students
             WHERE school_id = ? AND class_id = ? AND status = 'active'
             ORDER BY student_name`,
            [req.user.schoolId, classId]
        );

        const [currentTermRows] = await db.query(
            'SELECT term_id FROM terms WHERE school_id = ? AND is_current = 1 LIMIT 1',
            [req.user.schoolId]
        );
        const currentTermId = currentTermRows.length > 0 ? currentTermRows[0].term_id : null;

        const statusMap = {};
        const summaryMap = {};

        if (students.length > 0) {
            const studentIds = students.map((s) => s.student_id);

            const [attRows] = await db.query(
                `SELECT student_id, status
                 FROM attendance
                 WHERE school_id = ? AND class_id = ? AND attendance_date = ? AND student_id IN (?)`,
                [req.user.schoolId, classId, date, studentIds]
            );

            attRows.forEach((r) => {
                statusMap[r.student_id] = r.status;
            });

            const summarySql = currentTermId
                ? `SELECT student_id,
                          SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_days,
                          SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent_days
                   FROM attendance
                   WHERE school_id = ? AND class_id = ? AND student_id IN (?) AND (term_id = ? OR term_id IS NULL)
                   GROUP BY student_id`
                : `SELECT student_id,
                          SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_days,
                          SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent_days
                   FROM attendance
                   WHERE school_id = ? AND class_id = ? AND student_id IN (?)
                   GROUP BY student_id`;

            const summaryParams = currentTermId
                ? [req.user.schoolId, classId, studentIds, currentTermId]
                : [req.user.schoolId, classId, studentIds];

            const [sumRows] = await db.query(summarySql, summaryParams);
            sumRows.forEach((r) => {
                summaryMap[r.student_id] = {
                    present_days: Number(r.present_days) || 0,
                    absent_days: Number(r.absent_days) || 0
                };
            });
        }

        const list = students.map((s) => {
            const sum = summaryMap[s.student_id] || { present_days: 0, absent_days: 0 };
            return {
                student_id: s.student_id,
                student_name: s.student_name,
                section: s.section,
                status: statusMap[s.student_id] || null,
                present_days: sum.present_days,
                absent_days: sum.absent_days
            };
        });

        res.json({
            date,
            students: list
        });

    } catch (error) {
        console.error('Load attendance error:', error.message);
        res.status(500).json({ message: 'Could not load attendance.' });
    }
});


// SAVE ATTENDANCE FOR A CLASS AND DATE
router.post('/', async (req, res) => {
    const classId = Number(req.body.classId);
    const date = req.body.date;
    const records = Array.isArray(req.body.records) ? req.body.records : [];

    if (!Number.isInteger(classId) || classId < 1) {
        return res.status(400).json({ message: 'Choose a class.' });
    }

    if (!isValidDate(date)) {
        return res.status(400).json({ message: 'Choose a valid date.' });
    }

    if (records.length === 0) {
        return res.status(400).json({ message: 'Mark at least one student present or absent.' });
    }

    for (const r of records) {
        const sid = Number(r.studentId);
        if (!Number.isInteger(sid) || sid < 1 || (r.status !== 'present' && r.status !== 'absent')) {
            return res.status(400).json({ message: 'Each student must be marked present or absent.' });
        }
    }

    try {
        if (!(await isAssignedToClass(req.user.schoolId, req.user.userId, classId))) {
            return res.status(403).json({ message: 'You are not assigned to that class.' });
        }

        const [validStudents] = await db.query(
            `SELECT student_id FROM students
             WHERE school_id = ? AND class_id = ? AND status = 'active'`,
            [req.user.schoolId, classId]
        );
        const validSet = new Set(validStudents.map((s) => s.student_id));

        for (const r of records) {
            if (!validSet.has(Number(r.studentId))) {
                return res.status(400).json({ message: 'One or more students do not belong to this class.' });
            }
        }

        const [currentTermRows] = await db.query(
            'SELECT term_id FROM terms WHERE school_id = ? AND is_current = 1 LIMIT 1',
            [req.user.schoolId]
        );
        const currentTermId = currentTermRows.length > 0 ? currentTermRows[0].term_id : null;

        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();

            for (const r of records) {
                await connection.query(
                    `INSERT INTO attendance (school_id, class_id, student_id, term_id, attendance_date, status, marked_by)
                     VALUES (?, ?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE status = VALUES(status), marked_by = VALUES(marked_by), term_id = COALESCE(VALUES(term_id), term_id)`,
                    [req.user.schoolId, classId, Number(r.studentId), currentTermId, date, r.status, req.user.userId]
                );
            }

            await connection.commit();
            res.json({ message: 'Attendance saved.', saved: records.length });
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }

    } catch (error) {
        console.error('Save attendance error:', error.message);
        res.status(500).json({ message: 'Could not save attendance.' });
    }
});

module.exports = router;
