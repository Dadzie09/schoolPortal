const express = require('express');
const crypto = require('crypto');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

// Publishing results is for school admins only
router.use(requireAuth);
router.use(requireRole('school_admin'));


function round2(n) {
    return Math.round(n * 100) / 100;
}

function readIds(source) {
    return {
        classId: Number(source.classId),
        termId: Number(source.termId)
    };
}

function idsAreValid(ids) {
    return Number.isInteger(ids.classId) && ids.classId > 0 &&
        Number.isInteger(ids.termId) && ids.termId > 0;
}


// Works out the whole class result from the saved scores
async function computeResult(schoolId, classId, termId) {

    const [classRows] = await db.query(
        'SELECT class_name FROM classes WHERE class_id = ? AND school_id = ?',
        [classId, schoolId]
    );

    const [termRows] = await db.query(
        'SELECT academic_year, term_number FROM terms WHERE term_id = ? AND school_id = ?',
        [termId, schoolId]
    );

    if (classRows.length === 0 || termRows.length === 0) {
        return null;
    }

    const [schoolRows] = await db.query(
        'SELECT school_name, badge_url FROM schools WHERE school_id = ?',
        [schoolId]
    );

    // Grading settings
    let maxClass = 30;
    let maxExam = 70;
    let bands = [];

    const [settingsRows] = await db.query(
        'SELECT grading_id, max_class_score, max_exam_score FROM grading_settings WHERE school_id = ?',
        [schoolId]
    );

    if (settingsRows.length > 0) {
        maxClass = Number(settingsRows[0].max_class_score);
        maxExam = Number(settingsRows[0].max_exam_score);

        const [bandRows] = await db.query(
            'SELECT min_score, grade, remark FROM grade_bands WHERE grading_id = ?',
            [settingsRows[0].grading_id]
        );

        bands = bandRows
            .map((b) => ({ from: Number(b.min_score), grade: b.grade, remark: b.remark }))
            .sort((a, b) => b.from - a.from);
    }

    function gradeFor(total) {
        const match = bands.find((b) => total >= b.from);
        return match ? { grade: match.grade, remark: match.remark } : { grade: '', remark: '' };
    }

    // The subjects this class takes
    const [subjects] = await db.query(
        `SELECT s.subject_id, s.subject_name
         FROM class_subjects cs
         JOIN subjects s ON s.subject_id = cs.subject_id AND s.school_id = cs.school_id
         WHERE cs.school_id = ? AND cs.class_id = ?
         ORDER BY s.subject_name`,
        [schoolId, classId]
    );

    // The active students in the class
    const [studentRows] = await db.query(
        `SELECT student_id, student_name, section
         FROM students
         WHERE school_id = ? AND class_id = ? AND status = 'active'
         ORDER BY student_name`,
        [schoolId, classId]
    );

    // Their scores
    const scoreMap = {};

    if (studentRows.length > 0 && subjects.length > 0) {
        const [scoreRows] = await db.query(
            `SELECT student_id, subject_id, class_score, exam_score
             FROM scores
             WHERE school_id = ? AND term_id = ? AND student_id IN (?) AND subject_id IN (?)`,
            [
                schoolId, termId,
                studentRows.map((s) => s.student_id),
                subjects.map((s) => s.subject_id)
            ]
        );

        scoreRows.forEach((r) => {
            scoreMap[r.student_id + '-' + r.subject_id] = {
                class_score: Number(r.class_score),
                exam_score: Number(r.exam_score)
            };
        });
    }

    // Who teaches each subject in this class
    const [teacherRows] = await db.query(
        `SELECT ta.subject_id, u.full_name
         FROM teacher_assignments ta
         JOIN users u ON u.user_id = ta.teacher_id AND u.school_id = ta.school_id
         WHERE ta.school_id = ? AND ta.class_id = ?
         ORDER BY u.full_name`,
        [schoolId, classId]
    );

    const teacherMap = {};

    teacherRows.forEach((t) => {
        if (!teacherMap[t.subject_id]) {
            teacherMap[t.subject_id] = [];
        }
        teacherMap[t.subject_id].push(t.full_name);
    });

    // Attendance summary for this term
    const attendanceMap = {};
    if (studentRows.length > 0) {
        const [attRows] = await db.query(
            `SELECT student_id,
                    SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_days,
                    COUNT(*) AS total_days
             FROM attendance
             WHERE school_id = ? AND term_id = ? AND student_id IN (?)
             GROUP BY student_id`,
            [schoolId, termId, studentRows.map((s) => s.student_id)]
        );
        attRows.forEach((r) => {
            attendanceMap[r.student_id] = {
                present: Number(r.present_days) || 0,
                total: Number(r.total_days) || 0
            };
        });
    }

    // Each student's results
    const students = studentRows.map((st) => {

        const subjectResults = subjects.map((sub) => {
            const sc = scoreMap[st.student_id + '-' + sub.subject_id];

            if (!sc) {
                return {
                    subject_id: sub.subject_id,
                    subject_name: sub.subject_name,
                    class_score: null, exam_score: null, total: null, grade: '', remark: ''
                };
            }

            const total = round2(sc.class_score + sc.exam_score);
            const g = gradeFor(total);

            return {
                subject_id: sub.subject_id,
                subject_name: sub.subject_name,
                class_score: sc.class_score,
                exam_score: sc.exam_score,
                total: total,
                grade: g.grade,
                remark: g.remark
            };
        });

        const entered = subjectResults.filter((r) => r.total !== null);
        const totalMarks = round2(entered.reduce((sum, r) => sum + r.total, 0));

        return {
            student_id: st.student_id,
            student_name: st.student_name,
            section: st.section,
            subjects: subjectResults,
            total_marks: entered.length > 0 ? totalMarks : null,
            average: entered.length > 0 ? round2(totalMarks / entered.length) : null,
            subjects_entered: entered.length,
            position: null,
            attendance: attendanceMap[st.student_id] || { present: 0, total: 0 }
        };
    });

    // Positions by average. Equal averages share a position (1, 2, 2, 4).
    const ranked = students
        .filter((s) => s.average !== null)
        .sort((a, b) => b.average - a.average);

    ranked.forEach((s, i) => {
        s.position = (i > 0 && s.average === ranked[i - 1].average)
            ? ranked[i - 1].position
            : i + 1;
    });

    // How many students have a score in each subject
    const completeness = subjects.map((sub) => ({
        subject_id: sub.subject_id,
        subject_name: sub.subject_name,
        teachers: teacherMap[sub.subject_id] || [],
        entered: students.filter((s) =>
            s.subjects.find((r) => r.subject_id === sub.subject_id).total !== null
        ).length,
        total: students.length
    }));

    const complete = students.length > 0 && subjects.length > 0 &&
        completeness.every((c) => c.entered === c.total);

    // A fingerprint of the scores, to notice when a score changes after publishing
    const signature = crypto
        .createHash('sha1')
        .update(JSON.stringify(students.map((s) => [s.student_id, s.subjects.map((r) => r.total)])))
        .digest('hex');

    return {
        schoolName: schoolRows.length > 0 ? schoolRows[0].school_name : '',
        schoolBadge: schoolRows.length > 0 ? (schoolRows[0].badge_url || null) : null,
        className: classRows[0].class_name,
        termLabel: termRows[0].academic_year + ', Term ' + termRows[0].term_number,
        maxClass,
        maxExam,
        bands,
        hasGrading: bands.length > 0,
        subjects: subjects.map((s) => ({ subject_id: s.subject_id, subject_name: s.subject_name })),
        completeness,
        complete,
        classSize: students.length,
        students,
        signature
    };

}


// THE RESULTS OF A CLASS FOR A TERM (live), PLUS ITS PUBLISH STATUS
router.get('/', async (req, res) => {
    const ids = readIds(req.query);

    if (!idsAreValid(ids)) {
        return res.status(400).json({ message: 'Choose a class and a term.' });
    }

    try {
        const result = await computeResult(req.user.schoolId, ids.classId, ids.termId);

        if (!result) {
            return res.status(404).json({ message: 'Class or term not found.' });
        }

        const [publication] = await db.query(
            `SELECT status, published_at, snapshot
             FROM result_publications
             WHERE school_id = ? AND class_id = ? AND term_id = ?`,
            [req.user.schoolId, ids.classId, ids.termId]
        );

        const published = publication.length > 0 && publication[0].status === 'published';

        let changedSinceLastPublish = false;

        if (published) {
            const snapshot = publication[0].snapshot;
            changedSinceLastPublish = !snapshot || snapshot.signature !== result.signature;
        }

        res.json({
            ...result,
            published,
            publishedAt: published ? publication[0].published_at : null,
            changedSinceLastPublish
        });

    } catch (error) {
        console.error('Load results error:', error.message);
        res.status(500).json({ message: 'Could not load the results.' });
    }
});


// PUBLISH (OR PUBLISH AGAIN, TO UPDATE WHAT PARENTS SEE)
router.post('/publish', async (req, res) => {
    const ids = readIds(req.body);

    if (!idsAreValid(ids)) {
        return res.status(400).json({ message: 'Choose a class and a term.' });
    }

    try {
        const result = await computeResult(req.user.schoolId, ids.classId, ids.termId);

        if (!result) {
            return res.status(404).json({ message: 'Class or term not found.' });
        }

        if (result.students.length === 0) {
            return res.status(400).json({ message: 'This class has no active students.' });
        }

        if (result.subjects.length === 0) {
            return res.status(400).json({ message: 'This class has no subjects. Add them in the Subjects tab.' });
        }

        if (!result.hasGrading) {
            return res.status(400).json({ message: 'Set up grading first, in the Grading tab.' });
        }

        if (!result.complete && req.body.force !== true) {
            return res.status(409).json({ message: 'Some scores are missing.', incomplete: true });
        }

        // What parents will see
        const snapshot = JSON.stringify({
            schoolName: result.schoolName,
            className: result.className,
            termLabel: result.termLabel,
            maxClass: result.maxClass,
            maxExam: result.maxExam,
            classSize: result.classSize,
            subjects: result.subjects,
            students: result.students,
            signature: result.signature
        });

        await db.query(
            `INSERT INTO result_publications
                (school_id, class_id, term_id, status, published_by, published_at, snapshot)
             VALUES (?, ?, ?, 'published', ?, NOW(), ?)
             ON DUPLICATE KEY UPDATE
                status = 'published', published_by = ?, published_at = NOW(), snapshot = ?`,
            [
                req.user.schoolId, ids.classId, ids.termId, req.user.userId, snapshot,
                req.user.userId, snapshot
            ]
        );

        res.json({ message: 'Results published.' });

    } catch (error) {
        console.error('Publish results error:', error.message);
        res.status(500).json({ message: 'Could not publish the results.' });
    }
});


// UNPUBLISH (HIDE FROM PARENTS)
router.post('/unpublish', async (req, res) => {
    const ids = readIds(req.body);

    if (!idsAreValid(ids)) {
        return res.status(400).json({ message: 'Choose a class and a term.' });
    }

    try {
        const [found] = await db.query(
            `SELECT publication_id FROM result_publications
             WHERE school_id = ? AND class_id = ? AND term_id = ?`,
            [req.user.schoolId, ids.classId, ids.termId]
        );

        if (found.length === 0) {
            return res.status(404).json({ message: 'These results were not published.' });
        }

        await db.query(
            `UPDATE result_publications SET status = 'unpublished'
             WHERE school_id = ? AND class_id = ? AND term_id = ?`,
            [req.user.schoolId, ids.classId, ids.termId]
        );

        res.json({ message: 'Results hidden from parents.' });

    } catch (error) {
        console.error('Unpublish results error:', error.message);
        res.status(500).json({ message: 'Could not unpublish the results.' });
    }
});

module.exports = router;