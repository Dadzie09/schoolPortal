const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

// Everything about parent logins is for school admins only
router.use(requireAuth);
router.use(requireRole('school_admin'));


// A random 6-digit PIN that never starts with 0
function newPin() {
    return String(crypto.randomInt(100000, 1000000));
}


// Groups students by parent: { parentId: "Kofi Mensah (JHS 1), Esi Mensah (JHS 2)" }
async function childrenByParent(schoolId) {
    const [rows] = await db.query(
        `SELECT st.parent_id, st.student_name, c.class_name
         FROM students st
         JOIN classes c ON c.class_id = st.class_id AND c.school_id = st.school_id
         WHERE st.school_id = ?
         ORDER BY st.student_name`,
        [schoolId]
    );

    const map = {};

    rows.forEach((r) => {
        if (!map[r.parent_id]) {
            map[r.parent_id] = [];
        }
        map[r.parent_id].push(r.student_name + ' (' + r.class_name + ')');
    });

    return map;
}


// LIST PARENTS
router.get('/', async (req, res) => {
    try {
        const [parents] = await db.query(
            `SELECT parent_id, parent_name, phone, status,
                    (pin_hash IS NOT NULL) AS has_login
             FROM parent_accounts
             WHERE school_id = ?
             ORDER BY parent_name`,
            [req.user.schoolId]
        );

        const children = await childrenByParent(req.user.schoolId);

        res.json({
            parents: parents.map((p) => ({
                parent_id: p.parent_id,
                parent_name: p.parent_name,
                phone: p.phone,
                status: p.status,
                has_login: Number(p.has_login) === 1,
                children: (children[p.parent_id] || []).join(', ')
            }))
        });

    } catch (error) {
        console.error('List parents error:', error.message);
        res.status(500).json({ message: 'Could not load parents.' });
    }
});


// CREATE LOGINS FOR EVERY PARENT WHO DOES NOT HAVE ONE YET
router.post('/create-logins', async (req, res) => {
    const schoolId = req.user.schoolId;

    // PINs are shown only once, so they must never be cached
    res.set('Cache-Control', 'no-store');

    const connection = await db.getConnection();

    try {
        const [parents] = await connection.query(
            `SELECT parent_id, parent_name, phone
             FROM parent_accounts
             WHERE school_id = ? AND pin_hash IS NULL AND status = 'active'
             ORDER BY parent_name`,
            [schoolId]
        );

        if (parents.length === 0) {
            return res.json({ logins: [] });
        }

        // Make the PINs and scramble them, 20 at a time
        const prepared = [];

        for (let i = 0; i < parents.length; i += 20) {
            const chunk = parents.slice(i, i + 20);

            const done = await Promise.all(chunk.map(async (p) => {
                const pin = newPin();
                return { parent: p, pin: pin, hash: await bcrypt.hash(pin, 10) };
            }));

            prepared.push(...done);
        }

        const children = await childrenByParent(schoolId);
        const logins = [];

        await connection.beginTransaction();

        for (const item of prepared) {
            // Only save if the parent still has no PIN (protects against a double click)
            const [result] = await connection.query(
                `UPDATE parent_accounts
                 SET pin_hash = ?, failed_attempts = 0, locked_until = NULL
                 WHERE parent_id = ? AND school_id = ? AND pin_hash IS NULL`,
                [item.hash, item.parent.parent_id, schoolId]
            );

            if (result.affectedRows === 1) {
                logins.push({
                    parent_name: item.parent.parent_name,
                    phone: item.parent.phone,
                    pin: item.pin,
                    children: (children[item.parent.parent_id] || []).join(', ')
                });
            }
        }

        await connection.commit();

        res.json({ logins });

    } catch (error) {
        await connection.rollback();

        console.error('Create logins error:', error.message);
        res.status(500).json({ message: 'Could not create the logins.' });

    } finally {
        connection.release();
    }
});


// RESET ONE PARENT'S PIN (also works as "create a PIN" for one parent)
router.post('/:id/reset-pin', async (req, res) => {
    const id = Number(req.params.id);

    res.set('Cache-Control', 'no-store');

    if (!Number.isInteger(id)) {
        return res.status(400).json({ message: 'Invalid parent.' });
    }

    try {
        const [found] = await db.query(
            `SELECT parent_id, parent_name, phone
             FROM parent_accounts
             WHERE parent_id = ? AND school_id = ?`,
            [id, req.user.schoolId]
        );

        if (found.length === 0) {
            return res.status(404).json({ message: 'Parent not found.' });
        }

        const pin = newPin();
        const hash = await bcrypt.hash(pin, 10);

        // A new PIN also clears any lockout
        await db.query(
            `UPDATE parent_accounts
             SET pin_hash = ?, failed_attempts = 0, locked_until = NULL
             WHERE parent_id = ? AND school_id = ?`,
            [hash, id, req.user.schoolId]
        );

        const children = await childrenByParent(req.user.schoolId);

        res.json({
            login: {
                parent_name: found[0].parent_name,
                phone: found[0].phone,
                pin: pin,
                children: (children[id] || []).join(', ')
            }
        });

    } catch (error) {
        console.error('Reset PIN error:', error.message);
        res.status(500).json({ message: 'Could not reset the PIN.' });
    }
});

module.exports = router;