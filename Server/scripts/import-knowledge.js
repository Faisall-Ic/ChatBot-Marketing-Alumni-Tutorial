import fs from 'node:fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import KnowledgeBase from '../models/KnowledgeBase.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const DEFAULT_JSON_PATH = path.resolve(__dirname, '../data/knowledge-base.json');

function parseArgs(argv) {
  const args = {
    file: DEFAULT_JSON_PATH,
    replace: false,
    dryRun: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--replace') {
      args.replace = true;
    } else if (token === '--dry-run') {
      args.dryRun = true;
    } else if (token === '--file' && argv[i + 1]) {
      args.file = path.resolve(process.cwd(), argv[i + 1]);
      i += 1;
    }
  }

  return args;
}

function loadAndValidateItems(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`File JSON tidak ditemukan: ${filePath}`);
  }

  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed = JSON.parse(raw);

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('File JSON harus berupa array berisi minimal 1 item knowledge base.');
  }

  return parsed.map((item, idx) => {
    const category = typeof item?.category === 'string' ? item.category.trim() : '';
    const title = typeof item?.title === 'string' ? item.title.trim() : '';
    const content = typeof item?.content === 'string' ? item.content.trim() : '';

    if (!category || !title || !content) {
      throw new Error(
        `Item ke-${idx + 1} tidak valid: field category, title, dan content wajib berupa string non-kosong.`
      );
    }

    return { category, title, content };
  });
}

async function run() {
  const { file, replace, dryRun } = parseArgs(process.argv.slice(2));
  const items = loadAndValidateItems(file);

  console.log(`Loaded ${items.length} item valid dari: ${file}`);
  console.log(`Mode: ${dryRun ? 'DRY RUN (tidak mengubah DB)' : replace ? 'REPLACE (hapus lama & isi baru)' : 'UPSERT (update berdasarkan category+title, tambah jika baru)'}`);

  if (dryRun) {
    items.forEach((item, idx) => {
      console.log(`  ${idx + 1}. [${item.category}] ${item.title} (${item.content.length} karakter)`);
    });
    return;
  }

  await connectDB();

  try {
    if (replace) {
      const deleted = await KnowledgeBase.deleteMany({});
      console.log(`Menghapus ${deleted.deletedCount} dokumen lama dari knowledge_base...`);
      const now = new Date();
      const inserted = await KnowledgeBase.insertMany(
        items.map((item) => ({ ...item, updatedAt: now }))
      );
      console.log(`Berhasil memasukkan ${inserted.length} dokumen baru ke knowledge_base.`);
    } else {
      let insertedCount = 0;
      let updatedCount = 0;
      const now = new Date();

      for (const item of items) {
        const result = await KnowledgeBase.updateOne(
          { category: item.category, title: item.title },
          { $set: { content: item.content, updatedAt: now } },
          { upsert: true }
        );
        if (result.upsertedCount > 0) {
          insertedCount += 1;
        } else {
          updatedCount += 1;
        }
      }

      console.log(
        `Upsert selesai: ${insertedCount} dokumen baru ditambahkan, ${updatedCount} dokumen diperbarui.`
      );
    }

    const total = await KnowledgeBase.countDocuments();
    console.log(`Total dokumen aktif di knowledge_base sekarang: ${total}`);
  } finally {
    await mongoose.disconnect();
  }
}

run().catch(async (error) => {
  console.error('Gagal mengimpor knowledge_base:', error.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
