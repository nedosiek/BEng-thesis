const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

const s3Client = new S3Client({
  region: process.env.S3_REGION || 'eu-central-1',
  endpoint: process.env.S3_ENDPOINT,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY_ID,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
  },
  forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
});

/**
 * Wysyła bufor pliku do bucketa w chmurze (domyślnie oryginalny plik GPX).
 * Klucz obiektu: trips/<userId>/<uuid>.<rozszerzenie>
 */
async function uploadGpxToS3(fileBuffer, originalName, userId, contentType = 'application/gpx+xml') {
  const ext = path.extname(originalName) || '.gpx';
  const fileId = uuidv4();
  const s3Key = `trips/${userId}/${fileId}${ext}`;

  const command = new PutObjectCommand({
    Bucket: process.env.S3_BUCKET_NAME,
    Key: s3Key,
    Body: fileBuffer,
    ContentType: contentType,
    Metadata: {
      uploadedBy: userId,
      originalName: encodeURIComponent(originalName),
    },
  });

  await s3Client.send(command);

  // Adres obiektu w buckecie (działa dla endpointów S3-compatible, np. Supabase Storage)
  const endpoint = process.env.S3_ENDPOINT.replace(/\/$/, '');
  const s3Url = `${endpoint}/${process.env.S3_BUCKET_NAME}/${s3Key}`;

  return { s3Key, s3Url };
}

module.exports = { s3Client, uploadGpxToS3 };