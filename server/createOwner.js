// Run this to create or update the platform owner account using environment variables:
// OWNER_NAME="Platform Owner" OWNER_EMAIL="owner@example.com" OWNER_PASSWORD="your-strong-password" node createOwner.js

require('dotenv').config();

const bcrypt = require('bcrypt');
const db = require('./config/db');

async function createOwner() {
    const fullName = (process.env.OWNER_NAME || '').trim();
    const email = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
    const password = process.env.OWNER_PASSWORD || '';

    try {
        if (!fullName || !email || !password) {
            throw new Error('Set OWNER_NAME, OWNER_EMAIL, and OWNER_PASSWORD in your environment or .env before running this script.');
        }

        if (password.length < 8) {
            throw new Error('Use a password of at least 8 characters.');
        }

        const hash = await bcrypt.hash(password, 10);

        await db.query(
            `INSERT INTO platform_admins (full_name, email, password_hash)
             VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE
                full_name = VALUES(full_name),
                password_hash = VALUES(password_hash),
                status = 'active',
                failed_attempts = 0,
                locked_until = NULL`,
            [fullName, email, hash]
        );

        console.log('Done! Platform owner created.');
    } catch (error) {
        console.error('Failed:', error.message);
    } finally {
        process.exit();
    }
}

createOwner();
