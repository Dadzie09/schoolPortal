const express = require('express');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

// Everything here is for parents only, and only about their own children
router.use(requireAuth);
router.use(requireRole('parent'));

const METHOD_LABELS = {
    cash: 'Cash',
    mobile_money: 'Mobile money',
    bank: 'Bank',
    cheque: 'Cheque'
};

// Work in whole cents so adding and subtracting is exact
function cents(value) {
    return Math.round(Number(value) * 100);
}


// THE TERMS A PARENT CAN CHOOSE FROM
router.get('/terms', async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT term_id, academic_year, term_number, is_current
             FROM terms
             WHERE school_id = ?
             ORDER BY academic_year DESC, term_number DESC`,
            [req.user.schoolId]
        );

        res.json({
            terms: rows.map((t) => ({
                term_id: t.term_id,
                academic_year: t.academic_year,
                term_number: t.term_number,
                is_current: t.is_current === 1
            }))
        });

    } catch (error) {
        console.error('Parent terms error:', error.message);
        res.status(500).json({ message: 'Could not load the terms.' });
    }
});


// THIS PARENT'S CHILDREN: RESULTS FOR A TERM, AND FEES
router.get('/children', async (req, res) => {
    const termId = Number(req.query.termId);

    if (!Number.isInteger(termId) || termId < 1) {
        return res.status(400).json({ message: 'Choose a term.' });
    }

    const schoolId = req.user.schoolId;
    const parentId = req.user.parentId;

    try {
        const [termRows] = await db.query(
            'SELECT term_id FROM terms WHERE term_id = ? AND school_id = ?',
            [termId, schoolId]
        );

        if (termRows.length === 0) {
            return res.status(404).json({ message: 'Term not found.' });
        }

        // Only this parent's own children
        const [children] = await db.query(
            `SELECT st.student_id, st.student_name, st.section, c.class_name
             FROM students st
             JOIN classes c ON c.class_id = st.class_id AND c.school_id = st.school_id
             WHERE st.school_id = ? AND st.parent_id = ? AND st.status = 'active'
             ORDER BY st.student_name`,
            [schoolId, parentId]
        );

        if (children.length === 0) {
            return res.json({ children: [] });
        }

        const ids = children.map((c) => c.student_id);

        const [charges] = await db.query(
            `SELECT sc.student_id, sc.amount, t.academic_year, t.term_number
             FROM student_charges sc
             JOIN terms t ON t.term_id = sc.term_id AND t.school_id = sc.school_id
             WHERE sc.school_id = ? AND sc.student_id IN (?)
             ORDER BY t.academic_year DESC, t.term_number DESC`,
            [schoolId, ids]
        );

        // The internal payment note is not sent to parents
        const [payments] = await db.query(
            `SELECT student_id, amount, payment_method, receipt_number,
                    DATE_FORMAT(payment_date, '%Y-%m-%d') AS payment_date
             FROM payments
             WHERE school_id = ? AND student_id IN (?)
             ORDER BY payment_date DESC, payment_id DESC`,
            [schoolId, ids]
        );

        const [releases] = await db.query(
            `SELECT student_id FROM result_releases
             WHERE school_id = ? AND term_id = ? AND student_id IN (?)`,
            [schoolId, termId, ids]
        );

        const released = new Set(releases.map((r) => r.student_id));

        const [schoolRows] = await db.query(
            'SELECT hide_results_when_owing, badge_url FROM schools WHERE school_id = ?',
            [schoolId]
        );

        const rule = schoolRows.length > 0 && schoolRows[0].hide_results_when_owing === 1;
        const schoolBadge = schoolRows.length > 0 ? (schoolRows[0].badge_url || null) : null;

        const attendanceMap = {};
        const [attRows] = await db.query(
            `SELECT student_id,
                    SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_days,
                    COUNT(*) AS total_days
             FROM attendance
             WHERE school_id = ? AND term_id = ? AND student_id IN (?)
             GROUP BY student_id`,
            [schoolId, termId, ids]
        );
        attRows.forEach((r) => {
            attendanceMap[r.student_id] = {
                present: Number(r.present_days) || 0,
                total: Number(r.total_days) || 0
            };
        });

        // The published results for this term, one per class
        const [publications] = await db.query(
            `SELECT snapshot FROM result_publications
             WHERE school_id = ? AND term_id = ? AND status = 'published'`,
            [schoolId, termId]
        );

        const snapshots = publications
            .map((p) => (typeof p.snapshot === 'string' ? JSON.parse(p.snapshot) : p.snapshot))
            .filter((s) => s && Array.isArray(s.students));

        const result = children.map((child) => {

            const myCharges = charges.filter((c) => c.student_id === child.student_id);
            const myPayments = payments.filter((p) => p.student_id === child.student_id);

            const charged = myCharges.reduce((sum, c) => sum + cents(c.amount), 0);
            const paid = myPayments.reduce((sum, p) => sum + cents(p.amount), 0);
            const balance = charged - paid;

            // Find this child in a published class result
            let entry = null;
            let snapshot = null;

            for (const s of snapshots) {
                const found = s.students.find((st) => st.student_id === child.student_id);

                if (found) {
                    entry = found;
                    snapshot = s;
                    break;
                }
            }

            let results;

            if (!entry) {
                results = { status: 'not_published' };

            } else if (rule && balance > 0 && !released.has(child.student_id)) {
                results = { status: 'withheld', balance_owing: balance / 100 };

            } else {
                // Only this child's row, never the rest of the class
                results = {
                    status: 'published',
                    report: {
                        schoolName: snapshot.schoolName,
                        schoolBadge: schoolBadge || snapshot.schoolBadge || null,
                        className: snapshot.className,
                        termLabel: snapshot.termLabel,
                        maxClass: snapshot.maxClass,
                        maxExam: snapshot.maxExam,
                        classSize: snapshot.classSize,
                        student: {
                            student_name: entry.student_name,
                            section: entry.section,
                            subjects: entry.subjects,
                            total_marks: entry.total_marks,
                            average: entry.average,
                            position: entry.position,
                            attendance: attendanceMap[child.student_id] || entry.attendance || { present: 0, total: 0 }
                        }
                    }
                };
            }

            return {
                student_id: child.student_id,
                student_name: child.student_name,
                class_name: child.class_name,
                section: child.section,
                fees: {
                    charged: charged / 100,
                    paid: paid / 100,
                    balance: balance / 100,
                    charges: myCharges.map((c) => ({
                        label: c.academic_year + ', Term ' + c.term_number,
                        amount: Number(c.amount)
                    })),
                    payments: myPayments.map((p) => ({
                        date: p.payment_date,
                        amount: Number(p.amount),
                        method: METHOD_LABELS[p.payment_method] || p.payment_method,
                        receipt: p.receipt_number
                    }))
                },
                results
            };

        });

        res.json({ children: result });

    } catch (error) {
        console.error('Parent children error:', error.message);
        res.status(500).json({ message: 'Could not load your children\'s information.' });
    }
});

module.exports = router;