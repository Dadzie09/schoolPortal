const express = require('express');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

// Fees are for school admins only
router.use(requireAuth);
router.use(requireRole('school_admin'));

const MAX_AMOUNT = 99999999.99;
const METHODS = ['cash', 'mobile_money', 'bank', 'cheque'];


// A money amount with at most 2 decimals
function isMoney(value, allowZero) {
    return typeof value === 'number' && Number.isFinite(value) &&
        (allowZero ? value >= 0 : value > 0) &&
        value <= MAX_AMOUNT && Number(value.toFixed(2)) === value;
}

// Work in whole cents so adding and subtracting is exact
function cents(value) {
    return Math.round(Number(value) * 100);
}

function positiveInt(value) {
    const n = Number(value);
    return Number.isInteger(n) && n > 0 ? n : null;
}


async function termExists(schoolId, termId) {
    const [rows] = await db.query(
        'SELECT term_id FROM terms WHERE term_id = ? AND school_id = ?',
        [termId, schoolId]
    );
    return rows.length > 0;
}


// What a student has been charged, has paid, and still owes (all terms)
async function getBalance(schoolId, studentId) {
    const [[row]] = await db.query(
        `SELECT
            (SELECT COALESCE(SUM(amount), 0) FROM student_charges
              WHERE school_id = ? AND student_id = ?) AS charged,
            (SELECT COALESCE(SUM(amount), 0) FROM payments
              WHERE school_id = ? AND student_id = ?) AS paid`,
        [schoolId, studentId, schoolId, studentId]
    );

    const charged = cents(row.charged);
    const paid = cents(row.paid);

    return { charged: charged / 100, paid: paid / 100, balance: (charged - paid) / 100 };
}


//THE RESULTS RULE

router.get('/settings', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT hide_results_when_owing FROM schools WHERE school_id = ?',
            [req.user.schoolId]
        );

        res.json({ hideResultsWhenOwing: rows.length > 0 && rows[0].hide_results_when_owing === 1 });

    } catch (error) {
        console.error('Fee settings error:', error.message);
        res.status(500).json({ message: 'Could not load the fee settings.' });
    }
});

router.put('/settings', async (req, res) => {
    if (typeof req.body.hideResultsWhenOwing !== 'boolean') {
        return res.status(400).json({ message: 'Invalid setting.' });
    }

    try {
        await db.query(
            'UPDATE schools SET hide_results_when_owing = ? WHERE school_id = ?',
            [req.body.hideResultsWhenOwing ? 1 : 0, req.user.schoolId]
        );

        res.json({ message: 'Saved.' });

    } catch (error) {
        console.error('Save fee settings error:', error.message);
        res.status(500).json({ message: 'Could not save the setting.' });
    }
});


//FEES FOR A TERM

router.get('/', async (req, res) => {
    const termId = positiveInt(req.query.termId);

    if (!termId) {
        return res.status(400).json({ message: 'Choose a term.' });
    }

    try {
        if (!(await termExists(req.user.schoolId, termId))) {
            return res.status(404).json({ message: 'Term not found.' });
        }

        const [classes] = await db.query(
            `SELECT c.class_id, c.class_name, sf.fee_amount
             FROM classes c
             LEFT JOIN school_fees sf
               ON sf.school_id = c.school_id AND sf.class_id = c.class_id AND sf.term_id = ?
             WHERE c.school_id = ?
             ORDER BY c.sort_order, c.class_id`,
            [termId, req.user.schoolId]
        );

        // Students who have a fee for their class but are not charged yet
        const [[waiting]] = await db.query(
            `SELECT COUNT(*) AS total
             FROM students st
             JOIN school_fees sf
               ON sf.school_id = st.school_id AND sf.class_id = st.class_id AND sf.term_id = ?
             WHERE st.school_id = ? AND st.status = 'active'
               AND NOT EXISTS (
                   SELECT 1 FROM student_charges sc
                   WHERE sc.student_id = st.student_id AND sc.term_id = ?
               )`,
            [termId, req.user.schoolId, termId]
        );

        const [[charged]] = await db.query(
            'SELECT COUNT(*) AS total FROM student_charges WHERE school_id = ? AND term_id = ?',
            [req.user.schoolId, termId]
        );

        res.json({
            classes: classes.map((c) => ({
                class_id: c.class_id,
                class_name: c.class_name,
                fee_amount: c.fee_amount === null ? null : Number(c.fee_amount)
            })),
            toCharge: Number(waiting.total),
            alreadyCharged: Number(charged.total)
        });

    } catch (error) {
        console.error('Load fees error:', error.message);
        res.status(500).json({ message: 'Could not load the fees.' });
    }
});


router.put('/', async (req, res) => {
    const termId = positiveInt(req.body.termId);
    const fees = Array.isArray(req.body.fees) ? req.body.fees : [];

    if (!termId) {
        return res.status(400).json({ message: 'Choose a term.' });
    }

    if (fees.length === 0 || fees.length > 200) {
        return res.status(400).json({ message: 'There are no fees to save.' });
    }

    const cleaned = [];

    for (const f of fees) {
        const classId = positiveInt(f.classId);

        if (!classId) {
            return res.status(400).json({ message: 'One of the classes is not valid.' });
        }

        if (f.amount !== null && !isMoney(f.amount, true)) {
            return res.status(400).json({ message: 'Fees must be numbers of 0 or more, with at most 2 decimals.' });
        }

        cleaned.push({ classId, amount: f.amount });
    }

    const connection = await db.getConnection();

    try {
        if (!(await termExists(req.user.schoolId, termId))) {
            return res.status(404).json({ message: 'Term not found.' });
        }

        const [owned] = await connection.query(
            'SELECT class_id FROM classes WHERE school_id = ? AND class_id IN (?)',
            [req.user.schoolId, cleaned.map((f) => f.classId)]
        );

        if (owned.length !== new Set(cleaned.map((f) => f.classId)).size) {
            return res.status(400).json({ message: 'One of the classes was not found.' });
        }

        await connection.beginTransaction();

        for (const f of cleaned) {
            if (f.amount === null) {
                await connection.query(
                    'DELETE FROM school_fees WHERE school_id = ? AND class_id = ? AND term_id = ?',
                    [req.user.schoolId, f.classId, termId]
                );
            } else {
                await connection.query(
                    `INSERT INTO school_fees (school_id, class_id, term_id, fee_amount)
                     VALUES (?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE fee_amount = ?`,
                    [req.user.schoolId, f.classId, termId, f.amount, f.amount]
                );
            }
        }

        await connection.commit();

        res.json({ message: 'Fees saved.' });

    } catch (error) {
        await connection.rollback();

        console.error('Save fees error:', error.message);
        res.status(500).json({ message: 'Could not save the fees.' });

    } finally {
        connection.release();
    }
});


//CHARGE STUDENTS FOR A TERM

router.post('/charge', async (req, res) => {
    const termId = positiveInt(req.body.termId);

    if (!termId) {
        return res.status(400).json({ message: 'Choose a term.' });
    }

    try {
        if (!(await termExists(req.user.schoolId, termId))) {
            return res.status(404).json({ message: 'Term not found.' });
        }

        // Only students who have not been charged for this term yet
        const [result] = await db.query(
            `INSERT INTO student_charges (school_id, student_id, term_id, class_id, amount)
             SELECT st.school_id, st.student_id, sf.term_id, st.class_id, sf.fee_amount
             FROM students st
             JOIN school_fees sf
               ON sf.school_id = st.school_id AND sf.class_id = st.class_id AND sf.term_id = ?
             WHERE st.school_id = ? AND st.status = 'active'
               AND NOT EXISTS (
                   SELECT 1 FROM student_charges sc
                   WHERE sc.student_id = st.student_id AND sc.term_id = ?
               )`,
            [termId, req.user.schoolId, termId]
        );

        res.json({ charged: result.affectedRows });

    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'Charging was already done. Refresh and check.' });
        }

        console.error('Charge students error:', error.message);
        res.status(500).json({ message: 'Could not charge the students.' });
    }
});


//PAYMENTS

router.get('/balance', async (req, res) => {
    const studentId = positiveInt(req.query.studentId);

    if (!studentId) {
        return res.status(400).json({ message: 'Choose a student.' });
    }

    try {
        const [found] = await db.query(
            'SELECT student_id FROM students WHERE student_id = ? AND school_id = ?',
            [studentId, req.user.schoolId]
        );

        if (found.length === 0) {
            return res.status(404).json({ message: 'Student not found.' });
        }

        const [balance, [payRows]] = await Promise.all([
            getBalance(req.user.schoolId, studentId),
            db.query(
                `SELECT p.payment_id, p.amount, p.payment_date, p.payment_method,
                        p.receipt_number, p.payment_note,
                        t.academic_year, t.term_number
                 FROM payments p
                 JOIN terms t ON t.term_id = p.term_id AND t.school_id = p.school_id
                 WHERE p.school_id = ? AND p.student_id = ?
                 ORDER BY p.payment_date DESC, p.payment_id DESC`,
                [req.user.schoolId, studentId]
            )
        ]);

        res.json({
            ...balance,
            payments: payRows.map((p) => ({
                payment_id: p.payment_id,
                amount: Number(p.amount),
                date: p.payment_date instanceof Date
                    ? p.payment_date.toISOString().slice(0, 10)
                    : String(p.payment_date).slice(0, 10),
                method: p.payment_method,
                receipt: p.receipt_number || '',
                note: p.payment_note || '',
                term_label: p.academic_year + ', Term ' + p.term_number
            }))
        });

    } catch (error) {
        console.error('Balance error:', error.message);
        res.status(500).json({ message: 'Could not load the balance.' });
    }
});


router.post('/payments', async (req, res) => {
    const studentId = positiveInt(req.body.studentId);
    const amount = req.body.amount;
    const date = typeof req.body.date === 'string' ? req.body.date : '';
    const method = req.body.method;
    const receipt = typeof req.body.receipt === 'string' ? req.body.receipt.trim() : '';
    const note = typeof req.body.note === 'string' ? req.body.note.trim() : '';

    if (!studentId) {
        return res.status(400).json({ message: 'Choose a student.' });
    }

    if (!isMoney(amount, false)) {
        return res.status(400).json({ message: 'Enter an amount above 0, with at most 2 decimals.' });
    }

    // Validate date in YYYY-MM-DD format and not in the future
    const parsed = new Date(date + 'T00:00:00Z');

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) ||
        parsed.toISOString().slice(0, 10) !== date) {
        return res.status(400).json({ message: 'Choose a valid date.' });
    }

    if (parsed.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
        return res.status(400).json({ message: 'The payment date cannot be in the future.' });
    }

    if (!METHODS.includes(method)) {
        return res.status(400).json({ message: 'Choose how the money was paid.' });
    }

    if (receipt.length > 100) {
        return res.status(400).json({ message: 'The receipt number is too long.' });
    }

    if (note.length > 500) {
        return res.status(400).json({ message: 'The note is too long (500 characters at most).' });
    }

    try {
        const [studentRows] = await db.query(
            'SELECT class_id FROM students WHERE student_id = ? AND school_id = ?',
            [studentId, req.user.schoolId]
        );

        if (studentRows.length === 0) {
            return res.status(404).json({ message: 'Student not found.' });
        }

        // Payments are recorded in the current term
        const [termRows] = await db.query(
            'SELECT term_id FROM terms WHERE school_id = ? AND is_current = 1',
            [req.user.schoolId]
        );

        if (termRows.length === 0) {
            return res.status(400).json({ message: 'Make a term current first, in the Terms tab.' });
        }

        await db.query(
            `INSERT INTO payments
                (school_id, student_id, class_id, term_id, recorded_by,
                 amount, payment_date, payment_method, receipt_number, payment_note)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                req.user.schoolId, studentId, studentRows[0].class_id, termRows[0].term_id,
                req.user.userId, amount, date, method, receipt || null, note || null
            ]
        );

        res.status(201).json(await getBalance(req.user.schoolId, studentId));

    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'That receipt number was already used.' });
        }

        console.error('Record payment error:', error.message);
        res.status(500).json({ message: 'Could not record the payment.' });
    }
});


// LIST RECORDED PAYMENTS (filterable by classId and termId)
router.get('/payments', async (req, res) => {
    const termId = req.query.termId === 'all' || !req.query.termId ? null : positiveInt(req.query.termId);
    const classId = req.query.classId === 'all' || !req.query.classId ? null : positiveInt(req.query.classId);

    try {
        const params = [req.user.schoolId];
        let filters = '';

        if (termId) {
            filters += ' AND p.term_id = ?';
            params.push(termId);
        }

        if (classId) {
            filters += ' AND p.class_id = ?';
            params.push(classId);
        }

        const [rows] = await db.query(
            `SELECT p.payment_id, p.amount, p.payment_date, p.payment_method,
                    p.receipt_number, p.payment_note, p.created_at,
                    st.student_name, c.class_name,
                    t.academic_year, t.term_number,
                    u.full_name AS recorded_by_name
             FROM payments p
             JOIN students st ON st.student_id = p.student_id AND st.school_id = p.school_id
             JOIN classes c ON c.class_id = p.class_id AND c.school_id = p.school_id
             JOIN terms t ON t.term_id = p.term_id AND t.school_id = p.school_id
             LEFT JOIN users u ON u.user_id = p.recorded_by AND u.school_id = p.school_id
             WHERE p.school_id = ?${filters}
             ORDER BY p.payment_date DESC, p.payment_id DESC
             LIMIT 500`,
            params
        );

        res.json({
            payments: rows.map((r) => ({
                payment_id: r.payment_id,
                student_name: r.student_name,
                class_name: r.class_name,
                term_label: r.academic_year + ', Term ' + r.term_number,
                amount: Number(r.amount),
                date: r.payment_date instanceof Date
                    ? r.payment_date.toISOString().slice(0, 10)
                    : String(r.payment_date).slice(0, 10),
                method: r.payment_method,
                receipt: r.receipt_number || '',
                note: r.payment_note || '',
                recorded_by: r.recorded_by_name || ''
            }))
        });

    } catch (error) {
        console.error('List payments error:', error.message);
        res.status(500).json({ message: 'Could not load payment records.' });
    }
});


router.delete('/payments/:id', async (req, res) => {
    const paymentId = positiveInt(req.params.id);

    if (!paymentId) {
        return res.status(400).json({ message: 'Invalid payment.' });
    }

    try {
        const [rows] = await db.query(
            'SELECT payment_id, student_id FROM payments WHERE payment_id = ? AND school_id = ?',
            [paymentId, req.user.schoolId]
        );

        if (rows.length === 0) {
            return res.status(404).json({ message: 'Payment not found.' });
        }

        await db.query(
            'DELETE FROM payments WHERE payment_id = ? AND school_id = ?',
            [paymentId, req.user.schoolId]
        );

        const balance = await getBalance(req.user.schoolId, rows[0].student_id);
        res.json({ message: 'Payment voided.', ...balance });

    } catch (error) {
        console.error('Void payment error:', error.message);
        res.status(500).json({ message: 'Could not void the payment.' });
    }
});


//OVERVIEW

router.get('/overview', async (req, res) => {
    const termId = positiveInt(req.query.termId);
    const classId = req.query.classId === 'all' ? null : positiveInt(req.query.classId);

    if (!termId || (req.query.classId !== 'all' && !classId)) {
        return res.status(400).json({ message: 'Choose a class and a term.' });
    }

    try {
        if (!(await termExists(req.user.schoolId, termId))) {
            return res.status(404).json({ message: 'Term not found.' });
        }

        const [settings] = await db.query(
            'SELECT hide_results_when_owing FROM schools WHERE school_id = ?',
            [req.user.schoolId]
        );

        const rule = settings.length > 0 && settings[0].hide_results_when_owing === 1;

        const params = [termId, req.user.schoolId];
        let classFilter = '';

        if (classId) {
            classFilter = ' AND st.class_id = ?';
            params.push(classId);
        }

        const [rows] = await db.query(
            `SELECT st.student_id, st.student_name, c.class_name,
                    (SELECT COALESCE(SUM(amount), 0) FROM student_charges
                      WHERE school_id = st.school_id AND student_id = st.student_id) AS charged,
                    (SELECT COALESCE(SUM(amount), 0) FROM payments
                      WHERE school_id = st.school_id AND student_id = st.student_id) AS paid,
                    EXISTS (SELECT 1 FROM result_releases rr
                             WHERE rr.school_id = st.school_id AND rr.student_id = st.student_id
                               AND rr.term_id = ?) AS released
             FROM students st
             JOIN classes c ON c.class_id = st.class_id AND c.school_id = st.school_id
             WHERE st.school_id = ? AND st.status = 'active'${classFilter}
             ORDER BY c.sort_order, c.class_id, st.student_name`,
            params
        );

        const students = rows.map((r) => {
            const charged = cents(r.charged);
            const paid = cents(r.paid);
            const balance = charged - paid;
            const released = Number(r.released) === 1;

            let status = 'visible';

            if (rule && balance > 0) {
                status = released ? 'allowed' : 'withheld';
            }

            return {
                student_id: r.student_id,
                student_name: r.student_name,
                class_name: r.class_name,
                charged: charged / 100,
                paid: paid / 100,
                balance: balance / 100,
                status
            };
        });

        res.json({ hideResultsWhenOwing: rule, students });

    } catch (error) {
        console.error('Fee overview error:', error.message);
        res.status(500).json({ message: 'Could not load the overview.' });
    }
});


//ALLOW OR WITHHOLD RESULTS FOR ONE STUDENT

router.put('/releases', async (req, res) => {
    const studentId = positiveInt(req.body.studentId);
    const termId = positiveInt(req.body.termId);

    if (!studentId || !termId || typeof req.body.allowed !== 'boolean') {
        return res.status(400).json({ message: 'Invalid request.' });
    }

    try {
        const [found] = await db.query(
            'SELECT student_id FROM students WHERE student_id = ? AND school_id = ?',
            [studentId, req.user.schoolId]
        );

        if (found.length === 0 || !(await termExists(req.user.schoolId, termId))) {
            return res.status(404).json({ message: 'Student or term not found.' });
        }

        if (req.body.allowed) {
            await db.query(
                `INSERT IGNORE INTO result_releases (school_id, student_id, term_id, created_by)
                 VALUES (?, ?, ?, ?)`,
                [req.user.schoolId, studentId, termId, req.user.userId]
            );
        } else {
            await db.query(
                'DELETE FROM result_releases WHERE school_id = ? AND student_id = ? AND term_id = ?',
                [req.user.schoolId, studentId, termId]
            );
        }

        res.json({ message: 'Saved.' });

    } catch (error) {
        console.error('Release error:', error.message);
        res.status(500).json({ message: 'Could not save the change.' });
    }
});

module.exports = router;