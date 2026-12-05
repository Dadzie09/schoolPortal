const express = require('express');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

// Everything about students is for school admins only (for now)
router.use(requireAuth);
router.use(requireRole('school_admin'));


// A valid phone number has 10 digits and starts with 0 (restores leading 0 if Excel stripped it)
function cleanPhone(value) {
    let digits = String(value).replace(/\D/g, '');
    if (/^[1-9]\d{8}$/.test(digits)) {
        digits = '0' + digits;
    }
    return /^0\d{9}$/.test(digits) ? digits : '';
}


// Reads and checks what the form sent. Returns { error } or the cleaned values.
function readStudentInput(body) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const section = typeof body.section === 'string' ? body.section.trim() : '';
    const classId = Number(body.classId);
    const parentName = typeof body.parentName === 'string' ? body.parentName.trim() : '';
    const phone = typeof body.parentPhone === 'string' ? cleanPhone(body.parentPhone) : '';

    if (!name || name.length > 150) {
        return { error: 'Enter the student\'s full name.' };
    }

    if (section.length > 100) {
        return { error: 'The section or house name is too long.' };
    }

    if (!Number.isInteger(classId) || classId < 1) {
        return { error: 'Choose a class.' };
    }

    if (!parentName || parentName.length > 150) {
        return { error: 'Enter the parent or guardian\'s name.' };
    }

    if (!phone) {
        return { error: 'Enter a 10-digit phone number, like 0241234567.' };
    }

    return { name, section: section || null, classId, parentName, phone };
}


// Finds the parent with this phone number, or creates one without a PIN yet
async function findOrCreateParent(connection, schoolId, parentName, phone) {
    const [rows] = await connection.query(
        'SELECT parent_id, parent_name FROM parent_accounts WHERE school_id = ? AND phone = ?',
        [schoolId, phone]
    );

    if (rows.length > 0) {
        return { parentId: rows[0].parent_id, parentName: rows[0].parent_name, existing: true };
    }

    const [result] = await connection.query(
        'INSERT INTO parent_accounts (school_id, parent_name, phone) VALUES (?, ?, ?)',
        [schoolId, parentName, phone]
    );

    return { parentId: result.insertId, parentName: parentName, existing: false };
}


// Removes a parent who no longer has any students
async function removeParentIfUnused(connection, schoolId, parentId) {
    await connection.query(
        `DELETE FROM parent_accounts
         WHERE parent_id = ? AND school_id = ?
           AND NOT EXISTS (SELECT 1 FROM students WHERE parent_id = ? AND school_id = ?)`,
        [parentId, schoolId, parentId, schoolId]
    );
}


// LIST STUDENTS
router.get('/', async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT st.student_id, st.student_name, st.section, st.status,
                    st.class_id, c.class_name,
                    p.parent_name, p.phone
             FROM students st
             JOIN classes c ON c.class_id = st.class_id AND c.school_id = st.school_id
             JOIN parent_accounts p ON p.parent_id = st.parent_id AND p.school_id = st.school_id
             WHERE st.school_id = ?
             ORDER BY c.sort_order, c.class_id, st.student_name`,
            [req.user.schoolId]
        );

        res.json({
            students: rows.map((s) => ({
                student_id: s.student_id,
                student_name: s.student_name,
                section: s.section,
                status: s.status,
                class_id: s.class_id,
                class_name: s.class_name,
                parent_name: s.parent_name,
                parent_phone: s.phone
            }))
        });

    } catch (error) {
        console.error('List students error:', error.message);
        res.status(500).json({ message: 'Could not load students.' });
    }
});


// ADD A STUDENT (and the parent, if the phone number is new)
router.post('/', async (req, res) => {
    const input = readStudentInput(req.body);

    if (input.error) {
        return res.status(400).json({ message: input.error });
    }

    const connection = await db.getConnection();

    try {
        const [classRows] = await connection.query(
            'SELECT class_id FROM classes WHERE class_id = ? AND school_id = ?',
            [input.classId, req.user.schoolId]
        );

        if (classRows.length === 0) {
            return res.status(400).json({ message: 'Choose a class.' });
        }

        await connection.beginTransaction();

        const parent = await findOrCreateParent(
            connection, req.user.schoolId, input.parentName, input.phone
        );

        // The same child twice, in the same class, with the same parent
        if (parent.existing) {
            const [duplicate] = await connection.query(
                `SELECT student_id FROM students
                 WHERE school_id = ? AND class_id = ? AND parent_id = ? AND student_name = ?`,
                [req.user.schoolId, input.classId, parent.parentId, input.name]
            );

            if (duplicate.length > 0) {
                await connection.rollback();
                return res.status(409).json({
                    message: 'This student is already in that class with the same parent.'
                });
            }
        }

        const [result] = await connection.query(
            `INSERT INTO students (school_id, class_id, parent_id, student_name, section)
             VALUES (?, ?, ?, ?, ?)`,
            [req.user.schoolId, input.classId, parent.parentId, input.name, input.section]
        );

        await connection.commit();

        res.status(201).json({
            student: { student_id: result.insertId },
            linkedToParent: parent.existing ? parent.parentName : null
        });

    } catch (error) {
        await connection.rollback();

        console.error('Add student error:', error.message);
        res.status(500).json({ message: 'Could not add the student.' });

    } finally {
        connection.release();
    }
});


// IMPORT MANY STUDENTS FROM CSV
router.post('/import', async (req, res) => {
    const rawList = Array.isArray(req.body.students) ? req.body.students : [];

    if (rawList.length === 0) {
        return res.status(400).json({ message: 'No students to import.' });
    }

    if (rawList.length > 1000) {
        return res.status(400).json({ message: 'Import at most 1000 students at a time.' });
    }

    const cleaned = [];

    for (let i = 0; i < rawList.length; i++) {
        const input = readStudentInput(rawList[i] || {});
        if (input.error) {
            return res.status(400).json({ message: 'Row ' + (i + 1) + ': ' + input.error });
        }
        cleaned.push(input);
    }

    const connection = await db.getConnection();

    try {
        const [classRows] = await connection.query(
            'SELECT class_id FROM classes WHERE school_id = ?',
            [req.user.schoolId]
        );
        const validClassIds = new Set(classRows.map((c) => c.class_id));

        for (const item of cleaned) {
            if (!validClassIds.has(item.classId)) {
                return res.status(400).json({ message: 'One of the classes does not exist.' });
            }
        }

        await connection.beginTransaction();

        let imported = 0;
        let skipped = 0;

        for (const item of cleaned) {
            const parent = await findOrCreateParent(
                connection, req.user.schoolId, item.parentName, item.phone
            );

            const [duplicate] = await connection.query(
                `SELECT student_id FROM students
                 WHERE school_id = ? AND class_id = ? AND parent_id = ? AND student_name = ?`,
                [req.user.schoolId, item.classId, parent.parentId, item.name]
            );

            if (duplicate.length > 0) {
                skipped++;
                continue;
            }

            await connection.query(
                `INSERT INTO students (school_id, class_id, parent_id, student_name, section)
                 VALUES (?, ?, ?, ?, ?)`,
                [req.user.schoolId, item.classId, parent.parentId, item.name, item.section]
            );
            imported++;
        }

        await connection.commit();

        res.status(201).json({ imported, skipped });

    } catch (error) {
        await connection.rollback();
        console.error('Import students error:', error.message);
        res.status(500).json({ message: 'Could not import the students.' });
    } finally {
        connection.release();
    }
});


// ==========================================
// PROMOTION TAB ROUTES
// ==========================================

const crypto = require('crypto');

let nextClassColChecked = false;
async function ensureNextClassColumn() {
    if (nextClassColChecked) return;
    const [cols] = await db.query("SHOW COLUMNS FROM classes LIKE 'next_class_id'");
    if (cols.length === 0) {
        await db.query('ALTER TABLE classes ADD COLUMN next_class_id INT NULL DEFAULT NULL');
    }
    nextClassColChecked = true;
}

// LOAD PROMOTION MAP, ACTIVE STUDENTS, AND LAST PROMOTION BATCH
router.get('/promotion', async (req, res) => {
    try {
        await ensureNextClassColumn();

        const [classes] = await db.query(
            `SELECT class_id, class_name, next_class_id
             FROM classes
             WHERE school_id = ?
             ORDER BY sort_order, class_id`,
            [req.user.schoolId]
        );

        const [students] = await db.query(
            `SELECT student_id, student_name, class_id
             FROM students
             WHERE school_id = ? AND status = 'active'
             ORDER BY student_name`,
            [req.user.schoolId]
        );

        const [batches] = await db.query(
            `SELECT ph.batch_id, MIN(ph.promoted_at) AS promoted_at,
                    MAX(ph.reversed_at) AS reversed_at, COUNT(*) AS count,
                    u.full_name AS promoted_by_name
             FROM promotion_history ph
             LEFT JOIN users u ON u.user_id = ph.promoted_by AND u.school_id = ph.school_id
             WHERE ph.school_id = ?
             GROUP BY ph.batch_id, u.full_name
             ORDER BY MIN(ph.promotion_id) DESC
             LIMIT 1`,
            [req.user.schoolId]
        );

        res.json({
            classes,
            students,
            lastBatch: batches.length > 0 ? batches[0] : null
        });

    } catch (error) {
        console.error('Load promotion error:', error.message);
        res.status(500).json({ message: 'Could not load promotion details.' });
    }
});

// SAVE WHERE EACH CLASS GOES NEXT
router.put('/promotion-map', async (req, res) => {
    const map = Array.isArray(req.body.map) ? req.body.map : [];

    try {
        await ensureNextClassColumn();

        const [classes] = await db.query(
            'SELECT class_id FROM classes WHERE school_id = ?',
            [req.user.schoolId]
        );
        const validIds = new Set(classes.map((c) => c.class_id));

        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();

            for (const row of map) {
                const fromId = Number(row.fromClassId);
                const toVal = row.toClassId === null || row.toClassId === '' ? null : Number(row.toClassId);

                if (!validIds.has(fromId)) {
                    await connection.rollback();
                    return res.status(400).json({ message: 'Invalid class.' });
                }

                // toVal: null = stay, 0 = graduate (mark inactive), > 0 = target class_id
                if (toVal !== null && toVal !== 0 && (!validIds.has(toVal) || toVal === fromId)) {
                    await connection.rollback();
                    return res.status(400).json({ message: 'Invalid next class choice.' });
                }

                await connection.query(
                    'UPDATE classes SET next_class_id = ? WHERE class_id = ? AND school_id = ?',
                    [toVal, fromId, req.user.schoolId]
                );
            }

            await connection.commit();
            res.json({ message: 'Saved.' });
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }

    } catch (error) {
        console.error('Save promotion map error:', error.message);
        res.status(500).json({ message: 'Could not save the promotion map.' });
    }
});

// PROMOTE SELECTED STUDENTS
router.post('/promote', async (req, res) => {
    const rawIds = Array.isArray(req.body.studentIds) ? req.body.studentIds : [];
    const studentIds = Array.from(new Set(rawIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)));

    if (studentIds.length === 0) {
        return res.status(400).json({ message: 'Tick at least one student to promote.' });
    }

    const connection = await db.getConnection();

    try {
        await ensureNextClassColumn();

        const [classes] = await connection.query(
            'SELECT class_id, next_class_id FROM classes WHERE school_id = ?',
            [req.user.schoolId]
        );
        const nextMap = new Map(classes.map((c) => [c.class_id, c.next_class_id]));

        const [students] = await connection.query(
            `SELECT student_id, class_id
             FROM students
             WHERE school_id = ? AND status = 'active' AND student_id IN (?)`,
            [req.user.schoolId, studentIds]
        );

        const movable = students.filter((s) => {
            const dest = nextMap.get(s.class_id);
            return dest !== null && dest !== undefined;
        });

        if (movable.length === 0) {
            return res.status(400).json({
                message: 'Set where each class goes next and click Save first.'
            });
        }

        const batchId = crypto.randomUUID();

        await connection.beginTransaction();

        for (const s of movable) {
            const dest = nextMap.get(s.class_id);

            if (dest === 0) {
                // Graduating: keep in final class and mark inactive
                await connection.query(
                    `UPDATE students SET status = 'inactive'
                     WHERE student_id = ? AND school_id = ?`,
                    [s.student_id, req.user.schoolId]
                );
                await connection.query(
                    `INSERT INTO promotion_history
                        (batch_id, school_id, student_id, from_class_id, to_class_id, promoted_by)
                     VALUES (?, ?, ?, ?, ?, ?)`,
                    [batchId, req.user.schoolId, s.student_id, s.class_id, s.class_id, req.user.userId]
                );
            } else {
                await connection.query(
                    `UPDATE students SET class_id = ?
                     WHERE student_id = ? AND school_id = ?`,
                    [dest, s.student_id, req.user.schoolId]
                );
                await connection.query(
                    `INSERT INTO promotion_history
                        (batch_id, school_id, student_id, from_class_id, to_class_id, promoted_by)
                     VALUES (?, ?, ?, ?, ?, ?)`,
                    [batchId, req.user.schoolId, s.student_id, s.class_id, dest, req.user.userId]
                );
            }
        }

        await connection.commit();

        res.json({ promoted: movable.length, batchId });

    } catch (error) {
        await connection.rollback();
        console.error('Promote students error:', error.message);
        res.status(500).json({ message: 'Could not promote students.' });
    } finally {
        connection.release();
    }
});

// UNDO THE LAST PROMOTION BATCH
router.post('/promote/undo', async (req, res) => {
    const connection = await db.getConnection();

    try {
        const [batches] = await connection.query(
            `SELECT batch_id, MAX(reversed_at) AS reversed_at
             FROM promotion_history
             WHERE school_id = ?
             GROUP BY batch_id
             ORDER BY MIN(promotion_id) DESC
             LIMIT 1`,
            [req.user.schoolId]
        );

        if (batches.length === 0) {
            return res.status(404).json({ message: 'No promotion found to undo.' });
        }

        if (batches[0].reversed_at) {
            return res.status(400).json({ message: 'That promotion has already been undone.' });
        }

        const batchId = batches[0].batch_id;

        const [rows] = await connection.query(
            `SELECT student_id, from_class_id, to_class_id
             FROM promotion_history
             WHERE school_id = ? AND batch_id = ?`,
            [req.user.schoolId, batchId]
        );

        await connection.beginTransaction();

        for (const r of rows) {
            if (r.from_class_id === r.to_class_id) {
                await connection.query(
                    `UPDATE students SET status = 'active'
                     WHERE student_id = ? AND school_id = ?`,
                    [r.student_id, req.user.schoolId]
                );
            } else {
                await connection.query(
                    `UPDATE students SET class_id = ?
                     WHERE student_id = ? AND school_id = ?`,
                    [r.from_class_id, r.student_id, req.user.schoolId]
                );
            }
        }

        await connection.query(
            `UPDATE promotion_history SET reversed_at = NOW()
             WHERE school_id = ? AND batch_id = ?`,
            [req.user.schoolId, batchId]
        );

        await connection.commit();

        res.json({ restored: rows.length });

    } catch (error) {
        await connection.rollback();
        console.error('Undo promotion error:', error.message);
        res.status(500).json({ message: 'Could not undo the promotion.' });
    } finally {
        connection.release();
    }
});


// EDIT A STUDENT
router.put('/:id', async (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isInteger(id)) {
        return res.status(400).json({ message: 'Invalid student.' });
    }

    const input = readStudentInput(req.body);

    if (input.error) {
        return res.status(400).json({ message: input.error });
    }

    const connection = await db.getConnection();

    try {
        const [found] = await connection.query(
            `SELECT st.parent_id, p.phone
             FROM students st
             JOIN parent_accounts p ON p.parent_id = st.parent_id AND p.school_id = st.school_id
             WHERE st.student_id = ? AND st.school_id = ?`,
            [id, req.user.schoolId]
        );

        if (found.length === 0) {
            return res.status(404).json({ message: 'Student not found.' });
        }

        const [classRows] = await connection.query(
            'SELECT class_id FROM classes WHERE class_id = ? AND school_id = ?',
            [input.classId, req.user.schoolId]
        );

        if (classRows.length === 0) {
            return res.status(400).json({ message: 'Choose a class.' });
        }

        const oldParentId = found[0].parent_id;
        let newParentId = oldParentId;

        await connection.beginTransaction();

        if (found[0].phone === input.phone) {
            // Same phone number: only the parent's name may have changed
            await connection.query(
                'UPDATE parent_accounts SET parent_name = ? WHERE parent_id = ? AND school_id = ?',
                [input.parentName, oldParentId, req.user.schoolId]
            );
        } else {
            // New phone number: link to that parent (new parents get no PIN yet)
            const parent = await findOrCreateParent(
                connection, req.user.schoolId, input.parentName, input.phone
            );
            newParentId = parent.parentId;
        }

        await connection.query(
            `UPDATE students
             SET student_name = ?, section = ?, class_id = ?, parent_id = ?
             WHERE student_id = ? AND school_id = ?`,
            [input.name, input.section, input.classId, newParentId, id, req.user.schoolId]
        );

        if (newParentId !== oldParentId) {
            await removeParentIfUnused(connection, req.user.schoolId, oldParentId);
        }

        await connection.commit();

        res.json({ message: 'Student updated.', phoneChanged: newParentId !== oldParentId });

    } catch (error) {
        await connection.rollback();

        console.error('Update student error:', error.message);
        res.status(500).json({ message: 'Could not update the student.' });

    } finally {
        connection.release();
    }
});


// MARK A STUDENT ACTIVE OR INACTIVE
router.patch('/:id/status', async (req, res) => {
    const id = Number(req.params.id);
    const status = req.body.status;

    if (!Number.isInteger(id)) {
        return res.status(400).json({ message: 'Invalid student.' });
    }

    if (status !== 'active' && status !== 'inactive') {
        return res.status(400).json({ message: 'Invalid status.' });
    }

    try {
        const [found] = await db.query(
            'SELECT student_id FROM students WHERE student_id = ? AND school_id = ?',
            [id, req.user.schoolId]
        );

        if (found.length === 0) {
            return res.status(404).json({ message: 'Student not found.' });
        }

        await db.query(
            'UPDATE students SET status = ? WHERE student_id = ? AND school_id = ?',
            [status, id, req.user.schoolId]
        );

        res.json({ message: 'Student updated.' });

    } catch (error) {
        console.error('Student status error:', error.message);
        res.status(500).json({ message: 'Could not update the student.' });
    }
});


// DELETE A STUDENT (only possible if they have no scores, payments or promotion records)
router.delete('/:id', async (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isInteger(id)) {
        return res.status(400).json({ message: 'Invalid student.' });
    }

    const connection = await db.getConnection();

    try {
        const [found] = await connection.query(
            'SELECT parent_id FROM students WHERE student_id = ? AND school_id = ?',
            [id, req.user.schoolId]
        );

        if (found.length === 0) {
            return res.status(404).json({ message: 'Student not found.' });
        }

        await connection.beginTransaction();

        await connection.query(
            'DELETE FROM students WHERE student_id = ? AND school_id = ?',
            [id, req.user.schoolId]
        );

        await removeParentIfUnused(connection, req.user.schoolId, found[0].parent_id);

        await connection.commit();

        res.json({ message: 'Student deleted.' });

    } catch (error) {
        await connection.rollback();

        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json({
                message: 'This student has scores, payments or other records, so they cannot be deleted. Mark them inactive instead.'
            });
        }

        console.error('Delete student error:', error.message);
        res.status(500).json({ message: 'Could not delete the student.' });

    } finally {
        connection.release();
    }
});

module.exports = router;