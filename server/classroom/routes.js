const express = require('express');
const multer = require('multer');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');
const r2 = require('./r2');
const { autoSubmitExpired } = require('./autoSubmit');

const router = express.Router();

const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_PDF_BYTES },
    fileFilter: (req, file, cb) => {
        const nameOk = /\.pdf$/i.test(file.originalname || '');
        const mimeOk = file.mimetype === 'application/pdf';
        if (!nameOk && !mimeOk) {
            return cb(new Error('Only PDF files are allowed. Videos and other files cannot be uploaded.'));
        }
        cb(null, true);
    }
});

router.use(requireAuth);

// Ensure Classroom is enabled for this school
async function requireClassroomEnabled(req, res, next) {
    try {
        const [rows] = await db.query(
            'SELECT classroom_enabled FROM schools WHERE school_id = ?',
            [req.user.schoolId]
        );
        if (rows.length === 0 || rows[0].classroom_enabled !== 1) {
            return res.status(403).json({ message: 'Classroom is not enabled for this school.' });
        }
        next();
    } catch (error) {
        console.error('Classroom check error:', error.message);
        res.status(500).json({ message: 'Could not verify Classroom access.' });
    }
}

router.use(requireClassroomEnabled);

async function getCurrentTermId(schoolId) {
    const [rows] = await db.query(
        'SELECT term_id FROM terms WHERE school_id = ? AND is_current = 1 LIMIT 1',
        [schoolId]
    );
    return rows.length > 0 ? rows[0].term_id : null;
}

async function isTeacherAssigned(schoolId, teacherId, classId, subjectId) {
    const [rows] = await db.query(
        `SELECT assignment_id FROM teacher_assignments
         WHERE school_id = ? AND teacher_id = ? AND class_id = ? AND subject_id = ?
         LIMIT 1`,
        [schoolId, teacherId, classId, subjectId]
    );
    return rows.length > 0;
}

function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

function parseJson(val, fallback) {
    if (val === null || val === undefined) return fallback;
    if (typeof val === 'string') {
        try { return JSON.parse(val); } catch { return fallback; }
    }
    return val;
}

function toMysqlDateTime(dateInput) {
    const d = new Date(dateInput);
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString().slice(0, 19).replace('T', ' ');
}

function parseDbUtcDate(val) {
    if (!val) return null;
    if (val instanceof Date) return val;
    const s = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) {
        return new Date(s.replace(' ', 'T') + 'Z');
    }
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
}

function round2(n) {
    return Math.round(Number(n) * 100) / 100;
}


// TEACHER ROUTES


router.get('/teacher/assignments', requireRole('teacher'), async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT ta.class_id, c.class_name, ta.subject_id, s.subject_name
             FROM teacher_assignments ta
             JOIN classes c ON c.class_id = ta.class_id AND c.school_id = ta.school_id
             JOIN subjects s ON s.subject_id = ta.subject_id AND s.school_id = ta.school_id
             WHERE ta.school_id = ? AND ta.teacher_id = ?
             ORDER BY c.sort_order, c.class_id, s.subject_name`,
            [req.user.schoolId, req.user.userId]
        );
        res.json({ assignments: rows });
    } catch (error) {
        console.error('Classroom teacher assignments error:', error.message);
        res.status(500).json({ message: 'Could not load your classes.' });
    }
});

// LIST TEACHER'S UPLOADED PDF NOTES
router.get('/teacher/notes', requireRole('teacher'), async (req, res) => {
    const classId = Number(req.query.classId);
    const subjectId = Number(req.query.subjectId);

    if (!Number.isInteger(classId) || classId < 1 || !Number.isInteger(subjectId) || subjectId < 1) {
        return res.status(400).json({ message: 'Choose a class and subject.' });
    }

    try {
        if (!(await isTeacherAssigned(req.user.schoolId, req.user.userId, classId, subjectId))) {
            return res.status(403).json({ message: 'You are not assigned to that class and subject.' });
        }

        const currentTermId = await getCurrentTermId(req.user.schoolId);
        const termFilter = currentTermId ? ' AND (term_id = ? OR term_id IS NULL)' : '';
        const params = currentTermId
            ? [req.user.schoolId, classId, subjectId, currentTermId]
            : [req.user.schoolId, classId, subjectId];

        const [rows] = await db.query(
            `SELECT note_id, title, instructions, file_name, file_size, created_at
             FROM classroom_notes
             WHERE school_id = ? AND class_id = ? AND subject_id = ?${termFilter}
             ORDER BY created_at DESC, note_id DESC`,
            params
        );

        res.json({ notes: rows });
    } catch (error) {
        console.error('List teacher notes error:', error.message);
        res.status(500).json({ message: 'Could not load notes.' });
    }
});

// UPLOAD PDF NOTE TO CLOUDFLARE R2
router.post('/teacher/notes', requireRole('teacher'), (req, res) => {
    upload.single('pdf')(req, res, async (err) => {
        if (err) {
            if (err.code === 'LIMIT_FILE_SIZE') {
                return res.status(400).json({ message: 'PDF file must be 10 MB or smaller.' });
            }
            return res.status(400).json({ message: err.message || 'Invalid file upload.' });
        }

        const classId = Number(req.body.classId);
        const subjectId = Number(req.body.subjectId);
        const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
        const instructions = typeof req.body.instructions === 'string' ? req.body.instructions.trim() : '';

        if (!Number.isInteger(classId) || classId < 1 || !Number.isInteger(subjectId) || subjectId < 1) {
            return res.status(400).json({ message: 'Choose a class and subject.' });
        }
        if (!title || title.length > 200) {
            return res.status(400).json({ message: 'Enter a note title (200 characters max).' });
        }
        if (instructions.length > 2000) {
            return res.status(400).json({ message: 'Instructions are too long.' });
        }
        if (!req.file) {
            return res.status(400).json({ message: 'Choose a PDF file to upload.' });
        }
        if (!r2.isPdfBuffer(req.file.buffer)) {
            return res.status(400).json({ message: 'Only valid PDF files are allowed.' });
        }

        try {
            if (!(await isTeacherAssigned(req.user.schoolId, req.user.userId, classId, subjectId))) {
                return res.status(403).json({ message: 'You are not assigned to that class and subject.' });
            }

            const fileKey = await r2.uploadPdf({
                schoolId: req.user.schoolId,
                originalName: req.file.originalname,
                buffer: req.file.buffer
            });

            const currentTermId = await getCurrentTermId(req.user.schoolId);

            const [result] = await db.query(
                `INSERT INTO classroom_notes
                    (school_id, class_id, subject_id, term_id, teacher_id, title, instructions, file_key, file_name, file_size)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    req.user.schoolId,
                    classId,
                    subjectId,
                    currentTermId,
                    req.user.userId,
                    title,
                    instructions || null,
                    fileKey,
                    req.file.originalname || 'note.pdf',
                    req.file.size
                ]
            );

            res.status(201).json({
                message: 'PDF note uploaded.',
                note_id: result.insertId
            });
        } catch (error) {
            console.error('Upload note error:', error.message);
            res.status(500).json({ message: 'Could not upload the PDF note. Please try again.' });
        }
    });
});

// DELETE PDF NOTE
router.delete('/teacher/notes/:id', requireRole('teacher'), async (req, res) => {
    const noteId = Number(req.params.id);
    if (!Number.isInteger(noteId) || noteId < 1) {
        return res.status(400).json({ message: 'Invalid note.' });
    }

    try {
        const [rows] = await db.query(
            `SELECT note_id, file_key, class_id, subject_id
             FROM classroom_notes
             WHERE note_id = ? AND school_id = ?`,
            [noteId, req.user.schoolId]
        );
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Note not found.' });
        }
        const note = rows[0];
        if (!(await isTeacherAssigned(req.user.schoolId, req.user.userId, note.class_id, note.subject_id))) {
            return res.status(403).json({ message: 'You are not assigned to that class and subject.' });
        }

        await r2.deletePdf(note.file_key);
        await db.query('DELETE FROM classroom_notes WHERE note_id = ? AND school_id = ?', [noteId, req.user.schoolId]);

        res.json({ message: 'Note deleted.' });
    } catch (error) {
        console.error('Delete note error:', error.message);
        res.status(500).json({ message: 'Could not delete note.' });
    }
});

// LIST TEACHER'S QUIZZES / ASSIGNMENTS
router.get('/teacher/quizzes', requireRole('teacher'), async (req, res) => {
    const classId = Number(req.query.classId);
    const subjectId = Number(req.query.subjectId);

    if (!Number.isInteger(classId) || classId < 1 || !Number.isInteger(subjectId) || subjectId < 1) {
        return res.status(400).json({ message: 'Choose a class and subject.' });
    }

    try {
        if (!(await isTeacherAssigned(req.user.schoolId, req.user.userId, classId, subjectId))) {
            return res.status(403).json({ message: 'You are not assigned to that class and subject.' });
        }

        const currentTermId = await getCurrentTermId(req.user.schoolId);
        const termFilter = currentTermId ? ' AND (ca.term_id = ? OR ca.term_id IS NULL)' : '';
        const params = currentTermId
            ? [req.user.schoolId, classId, subjectId, currentTermId]
            : [req.user.schoolId, classId, subjectId];

        const [rows] = await db.query(
            `SELECT ca.assignment_id, ca.title, ca.instructions, ca.due_at, ca.max_attempts, ca.show_review, ca.created_at,
                    (SELECT COUNT(*) FROM classroom_questions cq WHERE cq.assignment_id = ca.assignment_id) AS question_count,
                    (SELECT COUNT(DISTINCT cat.student_id) FROM classroom_attempts cat
                      WHERE cat.assignment_id = ca.assignment_id AND cat.status = 'submitted') AS submitted_count
             FROM classroom_assignments ca
             WHERE ca.school_id = ? AND ca.class_id = ? AND ca.subject_id = ?${termFilter}
             ORDER BY ca.created_at DESC, ca.assignment_id DESC`,
            params
        );

        res.json({
            quizzes: rows.map((q) => ({
                ...q,
                due_at_iso: parseDbUtcDate(q.due_at) ? parseDbUtcDate(q.due_at).toISOString() : q.due_at,
                show_review: q.show_review === 1
            }))
        });
    } catch (error) {
        console.error('List quizzes error:', error.message);
        res.status(500).json({ message: 'Could not load assignments.' });
    }
});

// CREATE QUIZ / ASSIGNMENT (unlimited mixed MC + written questions; MC answer compulsory)
router.post('/teacher/quizzes', requireRole('teacher'), async (req, res) => {
    const classId = Number(req.body.classId);
    const subjectId = Number(req.body.subjectId);
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const instructions = typeof req.body.instructions === 'string' ? req.body.instructions.trim() : '';
    const dueAtSql = toMysqlDateTime(req.body.dueAt);
    const maxAttempts = Number(req.body.maxAttempts);
    const showReview = req.body.showReview === true;
    const questions = Array.isArray(req.body.questions) ? req.body.questions : [];

    if (!Number.isInteger(classId) || classId < 1 || !Number.isInteger(subjectId) || subjectId < 1) {
        return res.status(400).json({ message: 'Choose a class and subject.' });
    }
    if (!title || title.length > 200) {
        return res.status(400).json({ message: 'Enter an assignment title (200 characters max).' });
    }
    if (instructions.length > 3000) {
        return res.status(400).json({ message: 'Instructions are too long.' });
    }
    if (!dueAtSql) {
        return res.status(400).json({ message: 'Choose a valid deadline date and time.' });
    }
    if (maxAttempts !== 1 && maxAttempts !== 2) {
        return res.status(400).json({ message: 'Attempts must be 1 or 2.' });
    }
    if (questions.length === 0) {
        return res.status(400).json({ message: 'Add at least one question.' });
    }

    const cleanedQuestions = [];
    for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        const qNum = i + 1;
        const type = q.type === 'written' ? 'written' : q.type === 'mc' ? 'mc' : null;
        const text = typeof q.text === 'string' ? q.text.trim() : '';
        const marks = Number(q.marks);

        if (!type) {
            return res.status(400).json({ message: `Question ${qNum}: invalid question type.` });
        }
        if (!text) {
            return res.status(400).json({ message: `Question ${qNum}: enter the question text.` });
        }
        if (!Number.isFinite(marks) || marks <= 0 || marks > 1000) {
            return res.status(400).json({ message: `Question ${qNum}: enter valid marks above 0.` });
        }

        if (type === 'mc') {
            const optA = typeof q.optionA === 'string' ? q.optionA.trim() : '';
            const optB = typeof q.optionB === 'string' ? q.optionB.trim() : '';
            const optC = typeof q.optionC === 'string' ? q.optionC.trim() : '';
            const optD = typeof q.optionD === 'string' ? q.optionD.trim() : '';
            const correct = typeof q.correctOption === 'string' ? q.correctOption.trim().toLowerCase() : '';

            if (!optA || !optB) {
                return res.status(400).json({ message: `Question ${qNum}: provide at least options A and B.` });
            }
            const available = { a: optA, b: optB, c: optC, d: optD };
            if (!['a', 'b', 'c', 'd'].includes(correct) || !available[correct]) {
                return res.status(400).json({
                    message: `Question ${qNum}: you must choose the correct answer before sending.`
                });
            }

            cleanedQuestions.push({
                sortOrder: qNum,
                type: 'mc',
                text,
                optionA: optA,
                optionB: optB,
                optionC: optC || null,
                optionD: optD || null,
                correctOption: correct,
                marks: round2(marks)
            });
        } else {
            cleanedQuestions.push({
                sortOrder: qNum,
                type: 'written',
                text,
                optionA: null,
                optionB: null,
                optionC: null,
                optionD: null,
                correctOption: null,
                marks: round2(marks)
            });
        }
    }

    try {
        if (!(await isTeacherAssigned(req.user.schoolId, req.user.userId, classId, subjectId))) {
            return res.status(403).json({ message: 'You are not assigned to that class and subject.' });
        }

        const currentTermId = await getCurrentTermId(req.user.schoolId);
        const connection = await db.getConnection();

        try {
            await connection.beginTransaction();

            const [resAssign] = await connection.query(
                `INSERT INTO classroom_assignments
                    (school_id, class_id, subject_id, term_id, teacher_id, title, instructions, due_at, max_attempts, show_review)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    req.user.schoolId, classId, subjectId, currentTermId, req.user.userId,
                    title, instructions || null, dueAtSql, maxAttempts, showReview ? 1 : 0
                ]
            );
            const assignmentId = resAssign.insertId;

            for (const q of cleanedQuestions) {
                await connection.query(
                    `INSERT INTO classroom_questions
                        (assignment_id, school_id, sort_order, question_type, question_text,
                         option_a, option_b, option_c, option_d, correct_option, marks)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        assignmentId, req.user.schoolId, q.sortOrder, q.type, q.text,
                        q.optionA, q.optionB, q.optionC, q.optionD, q.correctOption, q.marks
                    ]
                );
            }

            await connection.commit();
            res.status(201).json({ message: 'Assignment sent to class.', assignment_id: assignmentId });
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }
    } catch (error) {
        console.error('Create quiz error:', error.message);
        res.status(500).json({ message: 'Could not create assignment.' });
    }
});

// TOGGLE SHOW REVIEW ON/OFF
router.patch('/teacher/quizzes/:id/review', requireRole('teacher'), async (req, res) => {
    const id = Number(req.params.id);
    const showReview = req.body.showReview;

    if (!Number.isInteger(id) || id < 1 || typeof showReview !== 'boolean') {
        return res.status(400).json({ message: 'Invalid request.' });
    }

    try {
        const [rows] = await db.query(
            'SELECT class_id, subject_id FROM classroom_assignments WHERE assignment_id = ? AND school_id = ?',
            [id, req.user.schoolId]
        );
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Assignment not found.' });
        }
        if (!(await isTeacherAssigned(req.user.schoolId, req.user.userId, rows[0].class_id, rows[0].subject_id))) {
            return res.status(403).json({ message: 'You are not assigned to that class and subject.' });
        }

        await db.query(
            'UPDATE classroom_assignments SET show_review = ? WHERE assignment_id = ? AND school_id = ?',
            [showReview ? 1 : 0, id, req.user.schoolId]
        );
        res.json({ message: showReview ? 'Review released to students.' : 'Review hidden from students.', show_review: showReview });
    } catch (error) {
        console.error('Toggle review error:', error.message);
        res.status(500).json({ message: 'Could not update review setting.' });
    }
});

// DELETE ASSIGNMENT
router.delete('/teacher/quizzes/:id', requireRole('teacher'), async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
        return res.status(400).json({ message: 'Invalid assignment.' });
    }

    try {
        const [rows] = await db.query(
            'SELECT class_id, subject_id FROM classroom_assignments WHERE assignment_id = ? AND school_id = ?',
            [id, req.user.schoolId]
        );
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Assignment not found.' });
        }
        if (!(await isTeacherAssigned(req.user.schoolId, req.user.userId, rows[0].class_id, rows[0].subject_id))) {
            return res.status(403).json({ message: 'You are not assigned to that class and subject.' });
        }

        await db.query('DELETE FROM classroom_assignments WHERE assignment_id = ? AND school_id = ?', [id, req.user.schoolId]);
        res.json({ message: 'Assignment deleted.' });
    } catch (error) {
        console.error('Delete quiz error:', error.message);
        res.status(500).json({ message: 'Could not delete assignment.' });
    }
});

// VIEW SUBMISSIONS FOR AN ASSIGNMENT
router.get('/teacher/quizzes/:id/submissions', requireRole('teacher'), async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
        return res.status(400).json({ message: 'Invalid assignment.' });
    }

    try {
        const [assignRows] = await db.query(
            `SELECT assignment_id, class_id, subject_id, title, due_at, max_attempts, show_review
             FROM classroom_assignments
             WHERE assignment_id = ? AND school_id = ?`,
            [id, req.user.schoolId]
        );
        if (assignRows.length === 0) {
            return res.status(404).json({ message: 'Assignment not found.' });
        }
        const assignment = assignRows[0];

        if (!(await isTeacherAssigned(req.user.schoolId, req.user.userId, assignment.class_id, assignment.subject_id))) {
            return res.status(403).json({ message: 'You are not assigned to that class and subject.' });
        }

        await autoSubmitExpired({ schoolId: req.user.schoolId, assignmentId: id });

        const [qRows] = await db.query(
            `SELECT question_type, marks FROM classroom_questions WHERE assignment_id = ?`,
            [id]
        );
        const maxMc = round2(qRows.filter((q) => q.question_type === 'mc').reduce((s, q) => s + Number(q.marks), 0));
        const maxWritten = round2(qRows.filter((q) => q.question_type === 'written').reduce((s, q) => s + Number(q.marks), 0));
        const maxTotal = round2(maxMc + maxWritten);
        const hasWritten = maxWritten > 0;

        const [students] = await db.query(
            `SELECT student_id, student_name, section
             FROM students
             WHERE school_id = ? AND class_id = ? AND status = 'active'
             ORDER BY student_name`,
            [req.user.schoolId, assignment.class_id]
        );

        const [attempts] = await db.query(
            `SELECT attempt_id, student_id, attempt_number, status, started_at, submitted_at,
                    mc_score, written_score, total_score, written_graded
             FROM classroom_attempts
             WHERE assignment_id = ? AND school_id = ?
             ORDER BY attempt_number DESC`,
            [id, req.user.schoolId]
        );

        const [reopens] = await db.query(
            `SELECT student_id, reopen_until, extra_attempt
             FROM classroom_reopens
             WHERE assignment_id = ? AND school_id = ?`,
            [id, req.user.schoolId]
        );
        const reopenMap = {};
        reopens.forEach((r) => {
            const d = parseDbUtcDate(r.reopen_until);
            reopenMap[r.student_id] = {
                reopen_until: d ? d.toISOString() : r.reopen_until,
                extra_attempt: r.extra_attempt === 1
            };
        });

        const latestByStudent = {};
        attempts.forEach((a) => {
            if (!latestByStudent[a.student_id]) {
                latestByStudent[a.student_id] = a;
            }
        });

        const rows = students.map((st) => {
            const att = latestByStudent[st.student_id] || null;
            return {
                student_id: st.student_id,
                student_name: st.student_name,
                section: st.section,
                reopen: reopenMap[st.student_id] || null,
                attempt: att ? {
                    attempt_id: att.attempt_id,
                    attempt_number: att.attempt_number,
                    status: att.status,
                    started_at: att.started_at,
                    submitted_at: att.submitted_at,
                    mc_score: Number(att.mc_score),
                    written_score: Number(att.written_score),
                    total_score: Number(att.total_score),
                    written_graded: att.written_graded === 1
                } : null
            };
        });

        res.json({
            assignment: {
                assignment_id: assignment.assignment_id,
                title: assignment.title,
                due_at: parseDbUtcDate(assignment.due_at)?.toISOString(),
                max_attempts: assignment.max_attempts,
                show_review: assignment.show_review === 1,
                max_mc: maxMc,
                max_written: maxWritten,
                max_total: maxTotal,
                has_written: hasWritten
            },
            students: rows
        });
    } catch (error) {
        console.error('List submissions error:', error.message);
        res.status(500).json({ message: 'Could not load submissions.' });
    }
});

// LOAD ONLY WRITTEN QUESTIONS + TYPED ANSWERS FOR ONE ATTEMPT (MC HIDDEN)
router.get('/teacher/attempts/:attemptId/written', requireRole('teacher'), async (req, res) => {
    const attemptId = Number(req.params.attemptId);
    if (!Number.isInteger(attemptId) || attemptId < 1) {
        return res.status(400).json({ message: 'Invalid attempt.' });
    }

    try {
        const [attRows] = await db.query(
            `SELECT cat.attempt_id, cat.assignment_id, cat.student_id, cat.mc_score, cat.written_score, cat.total_score,
                    cat.started_at, cat.submitted_at,
                    st.student_name, ca.class_id, ca.subject_id, ca.title
             FROM classroom_attempts cat
             JOIN classroom_assignments ca ON ca.assignment_id = cat.assignment_id
             JOIN students st ON st.student_id = cat.student_id AND st.school_id = cat.school_id
             WHERE cat.attempt_id = ? AND cat.school_id = ?`,
            [attemptId, req.user.schoolId]
        );
        if (attRows.length === 0) {
            return res.status(404).json({ message: 'Submission not found.' });
        }
        const att = attRows[0];

        if (!(await isTeacherAssigned(req.user.schoolId, req.user.userId, att.class_id, att.subject_id))) {
            return res.status(403).json({ message: 'You are not assigned to that class and subject.' });
        }

        const [writtenQs] = await db.query(
            `SELECT cq.question_id, cq.sort_order, cq.question_text, cq.marks,
                    cans.written_text, cans.marks_awarded
             FROM classroom_questions cq
             LEFT JOIN classroom_answers cans
               ON cans.question_id = cq.question_id AND cans.attempt_id = ?
             WHERE cq.assignment_id = ? AND cq.question_type = 'written'
             ORDER BY cq.sort_order`,
            [attemptId, att.assignment_id]
        );

        res.json({
            attempt: {
                attempt_id: att.attempt_id,
                student_name: att.student_name,
                title: att.title,
                mc_score: Number(att.mc_score),
                written_score: Number(att.written_score),
                total_score: Number(att.total_score),
                started_at: att.started_at,
                submitted_at: att.submitted_at
            },
            questions: writtenQs.map((q) => ({
                question_id: q.question_id,
                sort_order: q.sort_order,
                question_text: q.question_text,
                max_marks: Number(q.marks),
                written_text: q.written_text || '',
                marks_awarded: q.marks_awarded !== null && q.marks_awarded !== undefined ? Number(q.marks_awarded) : null
            }))
        });
    } catch (error) {
        console.error('Load written answers error:', error.message);
        res.status(500).json({ message: 'Could not load written answers.' });
    }
});

// SAVE MARKS FOR WRITTEN ANSWERS
router.post('/teacher/attempts/:attemptId/grade', requireRole('teacher'), async (req, res) => {
    const attemptId = Number(req.params.attemptId);
    const grades = Array.isArray(req.body.grades) ? req.body.grades : [];

    if (!Number.isInteger(attemptId) || attemptId < 1 || grades.length === 0) {
        return res.status(400).json({ message: 'Enter marks for the written questions.' });
    }

    try {
        const [attRows] = await db.query(
            `SELECT cat.attempt_id, cat.assignment_id, cat.mc_score, ca.class_id, ca.subject_id
             FROM classroom_attempts cat
             JOIN classroom_assignments ca ON ca.assignment_id = cat.assignment_id
             WHERE cat.attempt_id = ? AND cat.school_id = ?`,
            [attemptId, req.user.schoolId]
        );
        if (attRows.length === 0) {
            return res.status(404).json({ message: 'Submission not found.' });
        }
        const att = attRows[0];

        if (!(await isTeacherAssigned(req.user.schoolId, req.user.userId, att.class_id, att.subject_id))) {
            return res.status(403).json({ message: 'You are not assigned to that class and subject.' });
        }

        const [writtenQs] = await db.query(
            `SELECT question_id, marks FROM classroom_questions
             WHERE assignment_id = ? AND question_type = 'written'`,
            [att.assignment_id]
        );
        const maxMap = new Map(writtenQs.map((q) => [q.question_id, Number(q.marks)]));

        let writtenTotal = 0;
        const cleaned = [];
        for (const g of grades) {
            const qid = Number(g.questionId);
            const score = Number(g.marks);
            if (!maxMap.has(qid)) {
                return res.status(400).json({ message: 'Invalid question.' });
            }
            const max = maxMap.get(qid);
            if (!Number.isFinite(score) || score < 0 || score > max) {
                return res.status(400).json({ message: `Marks must be between 0 and ${max}.` });
            }
            const rScore = round2(score);
            writtenTotal = round2(writtenTotal + rScore);
            cleaned.push({ qid, marks: rScore });
        }

        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();

            for (const item of cleaned) {
                await connection.query(
                    `INSERT INTO classroom_answers (attempt_id, question_id, school_id, marks_awarded)
                     VALUES (?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE marks_awarded = VALUES(marks_awarded)`,
                    [attemptId, item.qid, req.user.schoolId, item.marks]
                );
            }

            const totalScore = round2(Number(att.mc_score) + writtenTotal);
            await connection.query(
                `UPDATE classroom_attempts
                 SET written_score = ?, total_score = ?, written_graded = 1
                 WHERE attempt_id = ? AND school_id = ?`,
                [writtenTotal, totalScore, attemptId, req.user.schoolId]
            );

            await connection.commit();
            res.json({ message: 'Marks saved.', written_score: writtenTotal, total_score: totalScore });
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }
    } catch (error) {
        console.error('Grade written error:', error.message);
        res.status(500).json({ message: 'Could not save marks.' });
    }
});

// REOPEN ASSIGNMENT FOR ONE SPECIFIC STUDENT
router.post('/teacher/quizzes/:id/reopen', requireRole('teacher'), async (req, res) => {
    const id = Number(req.params.id);
    const studentId = Number(req.body.studentId);
    const reopenUntilSql = toMysqlDateTime(req.body.reopenUntil);
    const extraAttempt = req.body.extraAttempt === true;

    if (!Number.isInteger(id) || id < 1 || !Number.isInteger(studentId) || studentId < 1 || !reopenUntilSql) {
        return res.status(400).json({ message: 'Choose a student and a new deadline date/time.' });
    }

    try {
        const [assignRows] = await db.query(
            'SELECT class_id, subject_id FROM classroom_assignments WHERE assignment_id = ? AND school_id = ?',
            [id, req.user.schoolId]
        );
        if (assignRows.length === 0) {
            return res.status(404).json({ message: 'Assignment not found.' });
        }
        const assignment = assignRows[0];

        if (!(await isTeacherAssigned(req.user.schoolId, req.user.userId, assignment.class_id, assignment.subject_id))) {
            return res.status(403).json({ message: 'You are not assigned to that class and subject.' });
        }

        const [stuRows] = await db.query(
            `SELECT student_id FROM students WHERE student_id = ? AND school_id = ? AND class_id = ? AND status = 'active'`,
            [studentId, req.user.schoolId, assignment.class_id]
        );
        if (stuRows.length === 0) {
            return res.status(404).json({ message: 'Student not found in this class.' });
        }

        await db.query(
            `INSERT INTO classroom_reopens (assignment_id, school_id, student_id, reopen_until, extra_attempt, reopened_by)
             VALUES (?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
                reopen_until = VALUES(reopen_until),
                extra_attempt = VALUES(extra_attempt),
                reopened_by = VALUES(reopened_by)`,
            [id, req.user.schoolId, studentId, reopenUntilSql, extraAttempt ? 1 : 0, req.user.userId]
        );

        res.json({ message: 'Assignment reopened for this student.' });
    } catch (error) {
        console.error('Reopen assignment error:', error.message);
        res.status(500).json({ message: 'Could not reopen assignment.' });
    }
});


// SHARED PDF DOWNLOAD (TEACHER OR PARENT IN SAME SCHOOL)

router.get('/notes/:noteId/download', requireRole('teacher', 'parent'), async (req, res) => {
    const noteId = Number(req.params.noteId);
    if (!Number.isInteger(noteId) || noteId < 1) {
        return res.status(400).json({ message: 'Invalid note.' });
    }

    try {
        const [rows] = await db.query(
            `SELECT note_id, school_id, class_id, subject_id, file_key, file_name
             FROM classroom_notes
             WHERE note_id = ? AND school_id = ?`,
            [noteId, req.user.schoolId]
        );
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Note not found.' });
        }
        const note = rows[0];

        if (req.user.role === 'teacher') {
            if (!(await isTeacherAssigned(req.user.schoolId, req.user.userId, note.class_id, note.subject_id))) {
                return res.status(403).json({ message: 'You are not allowed to download this note.' });
            }
        } else {
            const [childRows] = await db.query(
                `SELECT student_id FROM students
                 WHERE school_id = ? AND parent_id = ? AND class_id = ? AND status = 'active'
                 LIMIT 1`,
                [req.user.schoolId, req.user.parentId, note.class_id]
            );
            if (childRows.length === 0) {
                return res.status(403).json({ message: 'You are not allowed to download this note.' });
            }
        }

        const obj = await r2.getPdfObject(note.file_key);
        const safeName = String(note.file_name || 'note.pdf').replace(/["\r\n]/g, '');
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
        obj.Body.pipe(res);
    } catch (error) {
        console.error('Download note error:', error.message);
        res.status(500).json({ message: 'Could not download the PDF.' });
    }
});


// STUDENT / PARENT ROUTES

async function verifyParentStudent(schoolId, parentId, studentId) {
    const [rows] = await db.query(
        `SELECT st.student_id, st.student_name, st.class_id, c.class_name
         FROM students st
         JOIN classes c ON c.class_id = st.class_id AND c.school_id = st.school_id
         WHERE st.student_id = ? AND st.school_id = ? AND st.parent_id = ? AND st.status = 'active'`,
        [studentId, schoolId, parentId]
    );
    return rows[0] || null;
}

async function getEffectiveAccess(schoolId, studentId, assignment) {
    const now = new Date();
    const baseDue = parseDbUtcDate(assignment.due_at);

    const [reopenRows] = await db.query(
        `SELECT reopen_until, extra_attempt
         FROM classroom_reopens
         WHERE assignment_id = ? AND school_id = ? AND student_id = ?`,
        [assignment.assignment_id, schoolId, studentId]
    );
    const reopen = reopenRows[0] || null;
    const reopenDue = reopen ? parseDbUtcDate(reopen.reopen_until) : null;

    const effectiveDue = (reopenDue && (!baseDue || reopenDue > baseDue)) ? reopenDue : baseDue;
    const effectiveMaxAttempts = assignment.max_attempts + (reopen && reopen.extra_attempt === 1 ? 1 : 0);
    const isPastDue = effectiveDue ? now.getTime() > effectiveDue.getTime() : true;

    return {
        now,
        effectiveDue,
        effectiveMaxAttempts,
        isPastDue,
        reopened: Boolean(reopenDue && reopenDue.getTime() > now.getTime())
    };
}

// LIST THIS PARENT'S ACTIVE CHILDREN FOR CLASSROOM
router.get('/student/children', requireRole('parent'), async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT st.student_id, st.student_name, st.section, st.class_id, c.class_name
             FROM students st
             JOIN classes c ON c.class_id = st.class_id AND c.school_id = st.school_id
             WHERE st.school_id = ? AND st.parent_id = ? AND st.status = 'active'
             ORDER BY st.student_name`,
            [req.user.schoolId, req.user.parentId]
        );
        res.json({ children: rows });
    } catch (error) {
        console.error('Classroom children error:', error.message);
        res.status(500).json({ message: 'Could not load students.' });
    }
});

// SUBJECT CARDS FOR ONE STUDENT
router.get('/student/:studentId/subjects', requireRole('parent'), async (req, res) => {
    const studentId = Number(req.params.studentId);
    if (!Number.isInteger(studentId) || studentId < 1) {
        return res.status(400).json({ message: 'Invalid student.' });
    }

    try {
        const student = await verifyParentStudent(req.user.schoolId, req.user.parentId, studentId);
        if (!student) {
            return res.status(404).json({ message: 'Student not found.' });
        }

        const currentTermId = await getCurrentTermId(req.user.schoolId);
        const termFilter = currentTermId ? ' AND (term_id = ? OR term_id IS NULL)' : '';
        const termParam = currentTermId ? [currentTermId] : [];

        const [subjects] = await db.query(
            `SELECT s.subject_id, s.subject_name
             FROM class_subjects cs
             JOIN subjects s ON s.subject_id = cs.subject_id AND s.school_id = cs.school_id
             WHERE cs.school_id = ? AND cs.class_id = ?
             ORDER BY s.subject_name`,
            [req.user.schoolId, student.class_id]
        );

        const [noteCounts] = await db.query(
            `SELECT subject_id, COUNT(*) AS cnt
             FROM classroom_notes
             WHERE school_id = ? AND class_id = ?${termFilter}
             GROUP BY subject_id`,
            [req.user.schoolId, student.class_id, ...termParam]
        );

        const [assignCounts] = await db.query(
            `SELECT subject_id, COUNT(*) AS cnt
             FROM classroom_assignments
             WHERE school_id = ? AND class_id = ?${termFilter}
             GROUP BY subject_id`,
            [req.user.schoolId, student.class_id, ...termParam]
        );

        const noteMap = new Map(noteCounts.map((r) => [r.subject_id, Number(r.cnt)]));
        const assignMap = new Map(assignCounts.map((r) => [r.subject_id, Number(r.cnt)]));

        res.json({
            student,
            subjects: subjects.map((sub) => ({
                subject_id: sub.subject_id,
                subject_name: sub.subject_name,
                notes_count: noteMap.get(sub.subject_id) || 0,
                assignments_count: assignMap.get(sub.subject_id) || 0
            }))
        });
    } catch (error) {
        console.error('Student subjects error:', error.message);
        res.status(500).json({ message: 'Could not load subjects.' });
    }
});

// NOTES & ASSIGNMENTS INSIDE ONE SUBJECT FOR A STUDENT
router.get('/student/:studentId/subject/:subjectId', requireRole('parent'), async (req, res) => {
    const studentId = Number(req.params.studentId);
    const subjectId = Number(req.params.subjectId);
    if (!Number.isInteger(studentId) || studentId < 1 || !Number.isInteger(subjectId) || subjectId < 1) {
        return res.status(400).json({ message: 'Invalid request.' });
    }

    try {
        const student = await verifyParentStudent(req.user.schoolId, req.user.parentId, studentId);
        if (!student) {
            return res.status(404).json({ message: 'Student not found.' });
        }

        await autoSubmitExpired({ schoolId: req.user.schoolId, studentId });

        const currentTermId = await getCurrentTermId(req.user.schoolId);
        const termFilter = currentTermId ? ' AND (term_id = ? OR term_id IS NULL)' : '';
        const termParam = currentTermId ? [currentTermId] : [];

        const [notes] = await db.query(
            `SELECT note_id, title, instructions, file_name, file_size, created_at
             FROM classroom_notes
             WHERE school_id = ? AND class_id = ? AND subject_id = ?${termFilter}
             ORDER BY created_at DESC, note_id DESC`,
            [req.user.schoolId, student.class_id, subjectId, ...termParam]
        );

        const [assignments] = await db.query(
            `SELECT assignment_id, title, instructions, due_at, max_attempts, show_review, created_at
             FROM classroom_assignments
             WHERE school_id = ? AND class_id = ? AND subject_id = ?${termFilter}
             ORDER BY created_at DESC, assignment_id DESC`,
            [req.user.schoolId, student.class_id, subjectId, ...termParam]
        );

        const enriched = [];
        for (const a of assignments) {
            const access = await getEffectiveAccess(req.user.schoolId, studentId, a);
            const [attempts] = await db.query(
                `SELECT attempt_id, attempt_number, status, started_at, submitted_at,
                        mc_score, written_score, total_score, written_graded
                 FROM classroom_attempts
                 WHERE assignment_id = ? AND school_id = ? AND student_id = ?
                 ORDER BY attempt_number DESC`,
                [a.assignment_id, req.user.schoolId, studentId]
            );

            const inProgress = attempts.find((at) => at.status === 'in_progress') || null;
            const submitted = attempts.filter((at) => at.status === 'submitted');
            const latestSubmitted = submitted[0] || null;
            const attemptsUsed = submitted.length;

            const canContinue = Boolean(inProgress) && !access.isPastDue;
            const canStart = !inProgress && !access.isPastDue && attemptsUsed < access.effectiveMaxAttempts;

            enriched.push({
                assignment_id: a.assignment_id,
                title: a.title,
                instructions: a.instructions,
                due_at: access.effectiveDue ? access.effectiveDue.toISOString() : null,
                is_past_due: access.isPastDue,
                reopened: access.reopened,
                max_attempts: access.effectiveMaxAttempts,
                attempts_used: attemptsUsed,
                can_start: canStart,
                can_continue: canContinue,
                in_progress_attempt_id: canContinue ? inProgress.attempt_id : null,
                show_review: a.show_review === 1,
                latest_submitted: latestSubmitted ? {
                    attempt_id: latestSubmitted.attempt_id,
                    started_at: latestSubmitted.started_at,
                    submitted_at: latestSubmitted.submitted_at,
                    total_score: a.show_review === 1 ? Number(latestSubmitted.total_score) : null,
                    written_graded: latestSubmitted.written_graded === 1
                } : null
            });
        }

        res.json({
            server_now: new Date().toISOString(),
            notes,
            assignments: enriched
        });
    } catch (error) {
        console.error('Student subject items error:', error.message);
        res.status(500).json({ message: 'Could not load subject items.' });
    }
});

// FORMAT ATTEMPT QUESTIONS IN SHUFFLED ORDER WITHOUT CORRECT ANSWERS
async function buildAttemptPayload(attempt, assignment) {
    const [qRows] = await db.query(
        `SELECT question_id, question_type, question_text, option_a, option_b, option_c, option_d, marks
         FROM classroom_questions
         WHERE assignment_id = ?`,
        [assignment.assignment_id]
    );
    const qMap = new Map(qRows.map((q) => [q.question_id, q]));

    const [ansRows] = await db.query(
        `SELECT question_id, selected_option, written_text
         FROM classroom_answers
         WHERE attempt_id = ?`,
        [attempt.attempt_id]
    );
    const ansMap = new Map(ansRows.map((a) => [a.question_id, a]));

    const order = parseJson(attempt.question_order, []);
    const optOrders = parseJson(attempt.option_orders, {});

    const questions = order
        .map((qid) => qMap.get(qid))
        .filter(Boolean)
        .map((q, idx) => {
            const ans = ansMap.get(q.question_id);
            let options = [];
            if (q.question_type === 'mc') {
                const rawMap = { a: q.option_a, b: q.option_b, c: q.option_c, d: q.option_d };
                const keys = optOrders[String(q.question_id)] || ['a', 'b', 'c', 'd'];
                options = keys
                    .filter((k) => rawMap[k])
                    .map((k) => ({ key: k, text: rawMap[k] }));
            }
            return {
                question_id: q.question_id,
                number: idx + 1,
                type: q.question_type,
                text: q.question_text,
                marks: Number(q.marks),
                options,
                selected_option: ans ? ans.selected_option : null,
                written_text: ans ? (ans.written_text || '') : ''
            };
        });

    return {
        attempt_id: attempt.attempt_id,
        attempt_number: attempt.attempt_number,
        started_at: attempt.started_at,
        assignment_id: assignment.assignment_id,
        title: assignment.title,
        instructions: assignment.instructions,
        questions
    };
}

// START OR RESUME AN ATTEMPT
router.post('/student/:studentId/assignments/:assignmentId/start', requireRole('parent'), async (req, res) => {
    const studentId = Number(req.params.studentId);
    const assignmentId = Number(req.params.assignmentId);
    if (!Number.isInteger(studentId) || studentId < 1 || !Number.isInteger(assignmentId) || assignmentId < 1) {
        return res.status(400).json({ message: 'Invalid request.' });
    }

    try {
        const student = await verifyParentStudent(req.user.schoolId, req.user.parentId, studentId);
        if (!student) {
            return res.status(404).json({ message: 'Student not found.' });
        }

        const [assignRows] = await db.query(
            `SELECT assignment_id, class_id, title, instructions, due_at, max_attempts
             FROM classroom_assignments
             WHERE assignment_id = ? AND school_id = ? AND class_id = ?`,
            [assignmentId, req.user.schoolId, student.class_id]
        );
        if (assignRows.length === 0) {
            return res.status(404).json({ message: 'Assignment not found.' });
        }
        const assignment = assignRows[0];

        const access = await getEffectiveAccess(req.user.schoolId, studentId, assignment);
        if (access.isPastDue) {
            return res.status(403).json({ message: 'The deadline has passed. You can no longer open or submit this assignment.' });
        }

        const [attempts] = await db.query(
            `SELECT attempt_id, assignment_id, attempt_number, status, question_order, option_orders, started_at
             FROM classroom_attempts
             WHERE assignment_id = ? AND school_id = ? AND student_id = ?
             ORDER BY attempt_number DESC`,
            [assignmentId, req.user.schoolId, studentId]
        );

        const inProgress = attempts.find((a) => a.status === 'in_progress');
        if (inProgress) {
            const payload = await buildAttemptPayload(inProgress, assignment);
            payload.due_at = access.effectiveDue ? access.effectiveDue.toISOString() : null;
            return res.json(payload);
        }

        const submittedCount = attempts.filter((a) => a.status === 'submitted').length;
        if (submittedCount >= access.effectiveMaxAttempts) {
            return res.status(403).json({ message: 'You have used all allowed attempts for this assignment.' });
        }

        const [qRows] = await db.query(
            `SELECT question_id, question_type, option_a, option_b, option_c, option_d
             FROM classroom_questions
             WHERE assignment_id = ?`,
            [assignmentId]
        );
        if (qRows.length === 0) {
            return res.status(400).json({ message: 'This assignment has no questions yet.' });
        }

        const questionOrder = shuffle(qRows.map((q) => q.question_id));
        const optionOrders = {};
        qRows.forEach((q) => {
            if (q.question_type === 'mc') {
                const keys = ['a', 'b', 'c', 'd'].filter((k) => q['option_' + k]);
                optionOrders[String(q.question_id)] = shuffle(keys);
            }
        });

        const nextAttemptNum = attempts.length > 0 ? attempts[0].attempt_number + 1 : 1;

        const [insertRes] = await db.query(
            `INSERT INTO classroom_attempts
                (assignment_id, school_id, student_id, attempt_number, status, question_order, option_orders)
             VALUES (?, ?, ?, ?, 'in_progress', ?, ?)`,
            [
                assignmentId, req.user.schoolId, studentId, nextAttemptNum,
                JSON.stringify(questionOrder), JSON.stringify(optionOrders)
            ]
        );

        const [createdRows] = await db.query(
            `SELECT attempt_id, assignment_id, attempt_number, status, question_order, option_orders, started_at
             FROM classroom_attempts WHERE attempt_id = ?`,
            [insertRes.insertId]
        );

        const payload = await buildAttemptPayload(createdRows[0], assignment);
        payload.due_at = access.effectiveDue ? access.effectiveDue.toISOString() : null;
        res.status(201).json(payload);
    } catch (error) {
        console.error('Start attempt error:', error.message);
        res.status(500).json({ message: 'Could not start assignment.' });
    }
});

// AUTO-SAVE ONE ANSWER AS STUDENT GOES
router.put('/student/:studentId/attempts/:attemptId/answer', requireRole('parent'), async (req, res) => {
    const studentId = Number(req.params.studentId);
    const attemptId = Number(req.params.attemptId);
    const questionId = Number(req.body.questionId);
    const selectedOption = typeof req.body.selectedOption === 'string' ? req.body.selectedOption.trim().toLowerCase() : null;
    const writtenText = typeof req.body.writtenText === 'string' ? req.body.writtenText : null;

    if (!Number.isInteger(studentId) || studentId < 1 || !Number.isInteger(attemptId) || attemptId < 1 || !Number.isInteger(questionId) || questionId < 1) {
        return res.status(400).json({ message: 'Invalid request.' });
    }

    try {
        const student = await verifyParentStudent(req.user.schoolId, req.user.parentId, studentId);
        if (!student) {
            return res.status(404).json({ message: 'Student not found.' });
        }

        const [attRows] = await db.query(
            `SELECT cat.attempt_id, cat.assignment_id, cat.status, ca.due_at, ca.max_attempts
             FROM classroom_attempts cat
             JOIN classroom_assignments ca ON ca.assignment_id = cat.assignment_id
             WHERE cat.attempt_id = ? AND cat.school_id = ? AND cat.student_id = ?`,
            [attemptId, req.user.schoolId, studentId]
        );
        if (attRows.length === 0) {
            return res.status(404).json({ message: 'Attempt not found.' });
        }
        const att = attRows[0];

        if (att.status !== 'in_progress') {
            return res.status(400).json({ message: 'This attempt is already submitted.' });
        }

        const access = await getEffectiveAccess(req.user.schoolId, studentId, att);
        if (access.isPastDue) {
            return res.status(403).json({ message: 'The deadline has passed.' });
        }

        const [qRows] = await db.query(
            'SELECT question_id, question_type FROM classroom_questions WHERE question_id = ? AND assignment_id = ?',
            [questionId, att.assignment_id]
        );
        if (qRows.length === 0) {
            return res.status(404).json({ message: 'Question not found.' });
        }
        const q = qRows[0];

        if (q.question_type === 'mc') {
            if (selectedOption && !['a', 'b', 'c', 'd'].includes(selectedOption)) {
                return res.status(400).json({ message: 'Invalid option.' });
            }
            await db.query(
                `INSERT INTO classroom_answers (attempt_id, question_id, school_id, selected_option)
                 VALUES (?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE selected_option = VALUES(selected_option)`,
                [attemptId, questionId, req.user.schoolId, selectedOption]
            );
        } else {
            const text = writtenText ? writtenText.slice(0, 10000) : '';
            await db.query(
                `INSERT INTO classroom_answers (attempt_id, question_id, school_id, written_text)
                 VALUES (?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE written_text = VALUES(written_text)`,
                [attemptId, questionId, req.user.schoolId, text]
            );
        }

        res.json({ saved: true });
    } catch (error) {
        console.error('Save answer error:', error.message);
        res.status(500).json({ message: 'Could not save answer.' });
    }
});

// SUBMIT ATTEMPT (AUTO-GRADES MC ON SERVER; CHECKS SERVER CLOCK)
router.post('/student/:studentId/attempts/:attemptId/submit', requireRole('parent'), async (req, res) => {
    const studentId = Number(req.params.studentId);
    const attemptId = Number(req.params.attemptId);

    if (!Number.isInteger(studentId) || studentId < 1 || !Number.isInteger(attemptId) || attemptId < 1) {
        return res.status(400).json({ message: 'Invalid request.' });
    }

    try {
        const student = await verifyParentStudent(req.user.schoolId, req.user.parentId, studentId);
        if (!student) {
            return res.status(404).json({ message: 'Student not found.' });
        }

        const [attRows] = await db.query(
            `SELECT cat.attempt_id, cat.assignment_id, cat.status, ca.due_at, ca.max_attempts, ca.show_review
             FROM classroom_attempts cat
             JOIN classroom_assignments ca ON ca.assignment_id = cat.assignment_id
             WHERE cat.attempt_id = ? AND cat.school_id = ? AND cat.student_id = ?`,
            [attemptId, req.user.schoolId, studentId]
        );
        if (attRows.length === 0) {
            return res.status(404).json({ message: 'Attempt not found.' });
        }
        const att = attRows[0];

        if (att.status === 'submitted') {
            return res.status(400).json({ message: 'Already submitted.' });
        }

        const access = await getEffectiveAccess(req.user.schoolId, studentId, att);
        if (access.isPastDue) {
            return res.status(403).json({ message: 'The deadline has passed. Submission is closed.' });
        }

        const [qRows] = await db.query(
            `SELECT question_id, question_type, correct_option, marks
             FROM classroom_questions
             WHERE assignment_id = ?`,
            [att.assignment_id]
        );
        const [ansRows] = await db.query(
            `SELECT question_id, selected_option
             FROM classroom_answers
             WHERE attempt_id = ?`,
            [attemptId]
        );
        const ansMap = new Map(ansRows.map((a) => [a.question_id, a.selected_option]));

        let mcScore = 0;
        let hasWritten = false;

        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();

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
                        [attemptId, q.question_id, req.user.schoolId, picked, correct ? 1 : 0, awarded]
                    );
                } else {
                    hasWritten = true;
                }
            }

            await connection.query(
                `UPDATE classroom_attempts
                 SET status = 'submitted',
                     submitted_at = NOW(),
                     mc_score = ?,
                     total_score = ?,
                     written_graded = ?
                 WHERE attempt_id = ? AND school_id = ?`,
                [mcScore, mcScore, hasWritten ? 0 : 1, attemptId, req.user.schoolId]
            );

            await connection.commit();
            res.json({
                message: 'Assignment submitted!',
                show_review: att.show_review === 1
            });
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }
    } catch (error) {
        console.error('Submit attempt error:', error.message);
        res.status(500).json({ message: 'Could not submit assignment.' });
    }
});

// STUDENT REVIEW (ONLY IF TEACHER RELEASED REVIEW)
router.get('/student/:studentId/assignments/:assignmentId/review', requireRole('parent'), async (req, res) => {
    const studentId = Number(req.params.studentId);
    const assignmentId = Number(req.params.assignmentId);

    if (!Number.isInteger(studentId) || studentId < 1 || !Number.isInteger(assignmentId) || assignmentId < 1) {
        return res.status(400).json({ message: 'Invalid request.' });
    }

    try {
        const student = await verifyParentStudent(req.user.schoolId, req.user.parentId, studentId);
        if (!student) {
            return res.status(404).json({ message: 'Student not found.' });
        }

        await autoSubmitExpired({ schoolId: req.user.schoolId, studentId });

        const [assignRows] = await db.query(
            `SELECT assignment_id, title, show_review
             FROM classroom_assignments
             WHERE assignment_id = ? AND school_id = ? AND class_id = ?`,
            [assignmentId, req.user.schoolId, student.class_id]
        );
        if (assignRows.length === 0) {
            return res.status(404).json({ message: 'Assignment not found.' });
        }
        const assignment = assignRows[0];

        if (assignment.show_review !== 1) {
            return res.status(403).json({ message: 'Your teacher has not released the review yet.' });
        }

        const [attRows] = await db.query(
            `SELECT attempt_id, attempt_number, started_at, submitted_at, mc_score, written_score, total_score, written_graded
             FROM classroom_attempts
             WHERE assignment_id = ? AND school_id = ? AND student_id = ? AND status = 'submitted'
             ORDER BY attempt_number DESC
             LIMIT 1`,
            [assignmentId, req.user.schoolId, studentId]
        );
        if (attRows.length === 0) {
            return res.status(404).json({ message: 'No submitted attempt found.' });
        }
        const att = attRows[0];

        const [qRows] = await db.query(
            `SELECT cq.question_id, cq.sort_order, cq.question_type, cq.question_text,
                    cq.option_a, cq.option_b, cq.option_c, cq.option_d, cq.correct_option, cq.marks,
                    cans.selected_option, cans.written_text, cans.is_correct, cans.marks_awarded
             FROM classroom_questions cq
             LEFT JOIN classroom_answers cans
               ON cans.question_id = cq.question_id AND cans.attempt_id = ?
             WHERE cq.assignment_id = ?
             ORDER BY cq.sort_order`,
            [att.attempt_id, assignmentId]
        );

        const maxTotal = round2(qRows.reduce((s, q) => s + Number(q.marks), 0));

        res.json({
            title: assignment.title,
            attempt: {
                attempt_number: att.attempt_number,
                started_at: att.started_at,
                submitted_at: att.submitted_at,
                mc_score: Number(att.mc_score),
                written_score: Number(att.written_score),
                total_score: Number(att.total_score),
                max_total: maxTotal,
                written_graded: att.written_graded === 1
            },
            questions: qRows.map((q) => ({
                sort_order: q.sort_order,
                type: q.question_type,
                text: q.question_text,
                marks: Number(q.marks),
                options: q.question_type === 'mc'
                    ? ['a', 'b', 'c', 'd'].filter((k) => q['option_' + k]).map((k) => ({ key: k, text: q['option_' + k] }))
                    : [],
                correct_option: q.correct_option,
                selected_option: q.selected_option,
                written_text: q.written_text || '',
                is_correct: q.is_correct === 1,
                marks_awarded: q.marks_awarded !== null && q.marks_awarded !== undefined ? Number(q.marks_awarded) : null
            }))
        });
    } catch (error) {
        console.error('Review error:', error.message);
        res.status(500).json({ message: 'Could not load review.' });
    }
});

module.exports = router;
