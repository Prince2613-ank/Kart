import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

const s3Endpoint = process.env.S3_ENDPOINT ?? "http://localhost:8333";
const s3AccessKey = process.env.S3_ACCESS_KEY ?? "kart_s3";
const s3SecretKey = process.env.S3_SECRET_KEY ?? "kart_s3_pass";
export const S3_BUCKET = process.env.S3_BUCKET ?? "kart-media";

export const workerS3 = new S3Client({
  endpoint: s3Endpoint,
  region: "us-east-1",
  forcePathStyle: true,
  credentials: {
    accessKeyId: s3AccessKey,
    secretAccessKey: s3SecretKey,
  },
});

let bucketReady = false;

export async function ensureS3Bucket(): Promise<void> {
  if (bucketReady) return;
  try {
    await workerS3.send(new HeadBucketCommand({ Bucket: S3_BUCKET }));
    bucketReady = true;
  } catch {
    try {
      await workerS3.send(new CreateBucketCommand({ Bucket: S3_BUCKET }));
    } catch {
      // Bucket may have been created concurrently
    }
    bucketReady = true;
  }
}

export async function uploadPdfBuffer(key: string, body: Buffer): Promise<void> {
  await ensureS3Bucket();
  await workerS3.send(
    new PutObjectCommand({
      Bucket: S3_BUCKET,
      Key: key,
      Body: body,
      ContentType: "application/pdf",
    })
  );
}
