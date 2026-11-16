const express = require('express');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const AUDIENCES = ['everyone', 'parents', 'teachers'];

router.use(requireAuth);


// Reads the form. Returns { error } or the cleaned values.
function readNotice(body) {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const message = typeof body.body === 'string' ? body.body.trim() : '';
    const audience = body.audience;
    const classRaw = body.classId;

    if (!title || title.length > 200) {
        return { error: 'Enter a title of 200 characters or less.' };
    }

    if (!message || message.length > 1000) {
        return { error: 'Enter a message of 1000 characters or less.' };
    }

    if (!AUDIENCES.includes(audience)) {
        return { error: 'Choose who this announcement is for.' };
    }

    // An empty class means the whole school
    if (classRaw === null || classRaw === '' || classRaw === undefined) {
        return { title, message, audience, classId: null };
    }

    const classId = Number(classRaw);

    if (!Number.isInteger(classId) || classId < 1) {
        return { error: 'Choose a class, or leave it as the whole school.' };
    }

    return { title, message, audience, classId };
}


// One SELECT, with a different WHERE for each role.
// A class-specific notice is hidden from people outside that class.
function listSql(role) {
    const select = `SELECT a.announcement_id, a.title, a.body, a.audience,
                           a.class_id, c.class_name, a.created_at
                    FROM announcements a
                    LEFT JOIN classes c
                      ON c.class_id = a.class_id AND c.school_id = a.school_id
                    WHERE a.school_id = ?`;

    if (role === 'school_admin') {
        return {
            sql: select + ' ORDER BY a.created_at DESC, a.announcement_id DESC',
            params: (user) => [user.schoolId]
        };
    }

    if (role === 'teacher') {
        return {
            sql: select + ` AND a.audience IN ('everyone', 'teachers')
                            AND (
                                a.class_id IS NULL
                                OR a.class_id IN (
                                    SELECT class_id FROM teacher_assignments
                                    WHERE school_id = ? AND teacher_id = ?
                                )
                            )
                            ORDER BY a.created_at DESC, a.announcement_id DESC`,
            params: (user) => [user.schoolId, user.schoolId, user.userId]
        };
    }

    return {
        sql: select + ` AND a.audience IN ('everyone', 'parents')
                        AND (
                            a.class_id IS NULL
                            OR a.class_id IN (
                                SELECT class_id FROM students
                                WHERE school_id = ? AND parent_id = ? AND status = 'active'
                            )
                        )
                        ORDER BY a.created_at DESC, a.announcement_id DESC`,
        params: (user) => [user.schoolId, user.schoolId, user.parentId]
    };
}


// LIST THE NOTICES THIS PERSON IS ALLOWED TO SEE
router.get('/', requireRole('school_admin', 'teacher', 'parent'), async (req, res) => {
    try {
        const query = listSql(req.user.role);
        const [rows] = await db.query(query.sql, query.params(req.user));

        res.json({ notices: rows });

    } catch (error) {
        console.error('List notices error:', error.message);
        res.status(500).json({ message: 'Could not load announcements.' });
    }
});


// POST AN ANNOUNCEMENT (admins only)
router.post('/', requireRole('school_admin'), async (req, res) => {
    const input = readNotice(req.body);

    if (input.error) {
        return res.status(400).json({ message: input.error });
    }

    try {
        if (input.classId !== null) {
            const [classes] = await db.query(
                'SELECT class_id FROM classes WHERE class_id = ? AND school_id = ?',
                [input.classId, req.user.schoolId]
            );

            if (classes.length === 0) {
                return res.status(400).json({ message: 'Choose a class from your school.' });
            }
        }

        const [result] = await db.query(
            `INSERT INTO announcements
                (school_id, created_by, class_id, title, body, audience)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
                req.user.schoolId,
                req.user.userId,
                input.classId,
                input.title,
                input.message,
                input.audience
            ]
        );

        res.status(201).json({
            notice: {
                announcement_id: result.insertId,
                title: input.title,
                body: input.message,
                audience: input.audience,
                class_id: input.classId
            }
        });

    } catch (error) {
        console.error('Post notice error:', error.message);
        res.status(500).json({ message: 'Could not post the announcement.' });
    }
});


// DELETE AN ANNOUNCEMENT (admins only, and only their own school)
router.delete('/:id', requireRole('school_admin'), async (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id < 1) {
        return res.status(400).json({ message: 'Invalid announcement.' });
    }

    try {
        const [result] = await db.query(
            'DELETE FROM announcements WHERE announcement_id = ? AND school_id = ?',
            [id, req.user.schoolId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Announcement not found.' });
        }

        res.json({ message: 'Announcement deleted.' });

    } catch (error) {
        console.error('Delete notice error:', error.message);
        res.status(500).json({ message: 'Could not delete the announcement.' });
    }
});

module.exports = router;
