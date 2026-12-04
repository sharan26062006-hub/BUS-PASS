import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { getDailyNews, refreshDailyNews } from '../services/dailyNewsService.ts';
import { DAILY_NEWS_CATEGORIES } from '../../data/newsCategories.ts';

const router = Router();

const refreshLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many news refresh requests. Please wait a moment and try again.' },
});

router.get('/', async (req, res) => {
  try {
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : 'All';
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 120;

    if (
      category &&
      category !== 'All' &&
      !DAILY_NEWS_CATEGORIES.includes(category as any)
    ) {
      return res.status(400).json({ error: 'Unsupported news category.' });
    }

    const result = await getDailyNews({ category, q, limit });
    return res.json(result);
  } catch (error) {
    console.error('Get daily news error:', error);
    return res.status(500).json({ error: 'Unable to load daily news right now. Please try again.' });
  }
});

router.post('/refresh', refreshLimiter, async (req, res) => {
  try {
    const category = typeof req.body?.category === 'string' ? req.body.category.trim() : 'All';
    const q = typeof req.body?.q === 'string' ? req.body.q.slice(0, 120) : '';

    await refreshDailyNews('manual');
    const result = await getDailyNews({ category, q, limit: 120 });
    return res.json(result);
  } catch (error) {
    console.error('Refresh daily news error:', error);
    return res.status(500).json({ error: 'Unable to refresh daily news feeds right now.' });
  }
});

export default router;
