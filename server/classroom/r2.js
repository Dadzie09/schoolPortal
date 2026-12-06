const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const crypto = require('crypto');

function isConfigured() {
    return Boolean(
        process.env.R2_ACCOUNT_ID &&
        process.env.R2_ACCESS_KEY_ID &&
        process.env.R2_SECRET_ACCESS_KEY &&
        process.env.R2_BUCKET
    );
}

function getClient() {
    if (!isConfigured()) {
        throw new Error('Cloudflare R2 storage is not configured.');
    }
    return new S3Client({
        region: 'auto',
        endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        credentials: {
            accessKeyId: process.env.R2_ACCESS_KEY_ID,
            secretAccessKey: process.env.R2_SECRET_ACCESS_KEY
        }
    });
}

function isPdfBuffer(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 5) {
        return false;
    }
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

async function uploadPdf({ schoolId, originalName, buffer }) {
    if (!isPdfBuffer(buffer)) {
        throw new Error('Only valid PDF files are allowed.');
    }

    const safeName = String(originalName || 'note.pdf')
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 120);
    const unique = crypto.randomBytes(8).toString('hex');
    const key = `schools/${schoolId}/classroom/${Date.now()}-${unique}-${safeName}`;

    const client = getClient();
    await client.send(
        new PutObjectCommand({
            Bucket: process.env.R2_BUCKET,
            Key: key,
            Body: buffer,
            ContentType: 'application/pdf'
        })
    );

    return key;
}

async function getPdfObject(key) {
    const client = getClient();
    return client.send(
        new GetObjectCommand({
            Bucket: process.env.R2_BUCKET,
            Key: key
        })
    );
}

async function deletePdf(key) {
    if (!key || !isConfigured()) return;
    const client = getClient();
    await client.send(
        new DeleteObjectCommand({
            Bucket: process.env.R2_BUCKET,
            Key: key
        })
    );
}

module.exports = {
    isConfigured,
    isPdfBuffer,
    uploadPdf,
    getPdfObject,
    deletePdf
};
