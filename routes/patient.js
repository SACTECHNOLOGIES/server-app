// file: server/routes/patient.js
import express from 'express';
import Patient from '../models/Patient.js';
import authenticateToken from '../middleware/auth.js'; // We will create this middleware

const router = express.Router();

// This is the GET /api/patients route from your index.js
router.get("/", authenticateToken, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const searchQuery = req.query.search || '';
    const result = await Patient.fetchPatients(page, limit, searchQuery);
    res.json({
      ...result,
      currentPage: page
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// This is the POST /api/patients route from your index.js
router.post("/", authenticateToken, async (req, res) => {
  try {
    const newPatient = await Patient.createPatient(req.body);
    res.status(201).json({ success: true, patient: newPatient });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// This is the PUT /api/patients/:patientId route from your index.js
router.put("/:patientId", authenticateToken, async (req, res) => {
  try {
    const updatedPatient = await Patient.updatePatient(req.params.patientId, req.body);
    res.json({ success: true, patient: updatedPatient });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;