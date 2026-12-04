import { Router } from 'express';
import BotSetting from '../models/BotSetting.js';

const router = Router();

router.get('/status', async (req, res, next) => {
  try {
    const setting = await BotSetting.findOne({ key: 'global' }).lean();
    res.json({
      success: true,
      data: {
        isBotEnabled: setting ? Boolean(setting.isBotEnabled) : true,
        updatedBy: setting?.updatedBy || 'system',
        updatedAt: setting?.updatedAt || null,
      },
    });
  } catch (error) {
    next(error);
  }
});

router.patch('/status', async (req, res, next) => {
  try {
    if (typeof req.body?.isBotEnabled !== 'boolean') {
      return res.status(400).json({
        success: false,
        error: 'Field isBotEnabled harus bernilai boolean (true/false)',
      });
    }

    const updated = await BotSetting.findOneAndUpdate(
      { key: 'global' },
      {
        $set: {
          isBotEnabled: req.body.isBotEnabled,
          updatedBy: req.admin?.sub || 'admin',
          updatedAt: new Date(),
        },
      },
      { upsert: true, new: true }
    ).lean();

    res.json({
      success: true,
      data: {
        isBotEnabled: Boolean(updated.isBotEnabled),
        updatedBy: updated.updatedBy,
        updatedAt: updated.updatedAt,
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
