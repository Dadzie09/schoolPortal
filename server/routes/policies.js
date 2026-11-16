const express = require('express');
const db = require('../config/db');
const defaults = require('../policyDefaults');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

const MAX_LENGTH = 3000;

// Which policy lives in which column, and who reads it
const POLICIES = [
    { key: 'fees', column: 'policy_fees', title: 'Fees policy', readers: ['parent'] },
    { key: 'results', column: 'policy_results', title: 'Results policy', readers: ['parent'] },
    { key: 'privacy', column: 'policy_privacy', title: 'Privacy notice', readers: ['parent', 'teacher'] },
    { key: 'staff', column: 'policy_staff', title: 'Rules for teachers', readers: ['teacher'] }
];


// The school's saved policies. A policy never saved (NULL) uses the starter wording.
async function loadPolicies(schoolId) {
    const [rows] = await db.query(
        `SELECT policy_fees, policy_results, policy_privacy, policy_staff
         FROM school_policies WHERE school_id = ?`,
        [schoolId]
    );

    const saved = rows.length > 0 ? rows[0] : {};
    const result = {};

    POLICIES.forEach((p) => {
        const value = saved[p.column];
        result[p.key] = value === null || value === undefined ? defaults[p.key] : value;
    });

    return result;
}


// FOR THE ADMIN'S POLICIES TAB: all four, plus the starter wording and accepted terms
router.get('/', requireRole('school_admin'), async (req, res) => {
    try {
        const [acceptedRows] = await db.query(
            `SELECT ta.terms_version AS version, ta.accepted_at AS acceptedAt,
                    u.full_name AS acceptedBy, ps.terms_text AS text
             FROM terms_acceptances ta
             JOIN platform_settings ps ON ps.terms_version = ta.terms_version
             LEFT JOIN users u ON u.user_id = ta.accepted_by AND u.school_id = ta.school_id
             WHERE ta.school_id = ?
             ORDER BY ta.acceptance_id DESC
             LIMIT 1`,
            [req.user.schoolId]
        );

        res.json({
            policies: await loadPolicies(req.user.schoolId),
            defaults: defaults,
            acceptedTerms: acceptedRows.length > 0 ? acceptedRows[0] : null
        });

    } catch (error) {
        console.error('Load policies error:', error.message);
        res.status(500).json({ message: 'Could not load the policies.' });
    }
});


// FOR TEACHERS AND PARENTS: only the policies meant for them
router.get('/view', requireRole('school_admin', 'teacher', 'parent'), async (req, res) => {
    try {
        const policies = await loadPolicies(req.user.schoolId);

        const visible = POLICIES
            .filter((p) => req.user.role === 'school_admin' || p.readers.includes(req.user.role))
            .map((p) => ({ key: p.key, title: p.title, text: policies[p.key] }))
            .filter((p) => p.text.trim() !== '');

        res.json({ policies: visible });

    } catch (error) {
        console.error('View policies error:', error.message);
        res.status(500).json({ message: 'Could not load the policies.' });
    }
});


// SAVE THE POLICIES (admins only)
router.put('/', requireRole('school_admin'), async (req, res) => {
    const values = {};

    for (const p of POLICIES) {
        const text = req.body[p.key];

        if (typeof text !== 'string') {
            return res.status(400).json({ message: 'Invalid policy text.' });
        }

        if (text.length > MAX_LENGTH) {
            return res.status(400).json({
                message: p.title + ' is too long (' + MAX_LENGTH + ' characters at most).'
            });
        }

        values[p.key] = text.trim();
    }

    try {
        await db.query(
            `INSERT INTO school_policies
                (school_id, updated_by, policy_fees, policy_results, policy_privacy, policy_staff)
             VALUES (?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
                updated_by = ?, policy_fees = ?, policy_results = ?,
                policy_privacy = ?, policy_staff = ?`,
            [
                req.user.schoolId, req.user.userId,
                values.fees, values.results, values.privacy, values.staff,
                req.user.userId,
                values.fees, values.results, values.privacy, values.staff
            ]
        );

        res.json({ message: 'Policies saved.' });

    } catch (error) {
        console.error('Save policies error:', error.message);
        res.status(500).json({ message: 'Could not save the policies.' });
    }
});

module.exports = router;