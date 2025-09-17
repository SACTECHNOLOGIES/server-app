// file: server/routes/screening.js
import express from 'express';
import Screening from '../models/Screening.js';
import authenticateToken from '../middleware/auth.js';
import jwt from 'jsonwebtoken';

const router = express.Router();

// This is the POST /api/screenings route from your index.js
router.post("/", authenticateToken, async (req, res) => {
  try {
    const { imageData, patientId } = req.body;
    const newScreening = await Screening.createScreening({
      patientId,
      imageData,
      // The auth middleware gives us the user's primary key `id`
      operatorId: req.user.id 
    });
    res.json({ success: true, screening_id: newScreening.screening_id });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// This is the GET /api/screenings/:screeningId route from your index.js
router.get("/:screeningId", authenticateToken, async (req, res) => {
  try {
    const screening = await Screening.getScreening(req.params.screeningId);
    res.json({ screening });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// This is the POST /api/screenings/:screeningId/process route from your index.js
router.post("/:screeningId/process", authenticateToken, async (req, res) => {
  try {
    const { screeningId } = req.params;
    const result = await Screening.processScreening(screeningId, req.user.id);
    res.json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// This is the POST /api/process-image route from your index.js
router.post("/process-image", authenticateToken, async (req, res) => {
  try {
    const { imageData } = req.body;
    const result = await Screening.processImage(imageData, req.user.id);
    res.json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;