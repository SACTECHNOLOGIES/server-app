// file: server/index.js

import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from 'url';
import { exec, execSync } from "child_process";

// --- Database and Model Imports (Sequelize) ---
import sequelize from './config/database.js'; // Your new Sequelize connection
import User from './models/User.js';
import Patient from './models/Patient.js';
import Screening from './models/Screening.js';
import HistoricalData from './models/HistoricalData.js';

// --- Route Imports (Clean and Organized) ---
import authRoutes from './routes/auth.js';
import patientRoutes from './routes/patient.js';
import screeningRoutes from './routes/screening.js';

// --- Initial Setup ---
dotenv.config();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const PORT = process.env.PORT || 5000;

// --- Middleware ---
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));

// --- API Routes ---
// This is now much cleaner. We tell Express where to find the routes.
app.use('/api/auth', authRoutes);
app.use('/api/patients', patientRoutes);
app.use('/api/screenings', screeningRoutes);

// --- Standalone Utility Routes (kept here for simplicity) ---
async function extractPatientDataFromAadhar(imageBase64) {
  try {
    const scriptPath = path.join(__dirname, 'utils', 'aadhar_extractor.py');
    const result = execSync(`python3 ${scriptPath}`, {
      input: imageBase64,
      encoding: 'utf-8',
      maxBuffer: 10 * 1024 * 1024
    });
    return JSON.parse(result.trim());
  } catch (error) {
    console.error("Aadhar extraction error:", error);
    return { success: false, error: "Failed to extract patient information" };
  }
}

app.post("/api/extract-aadhar-data", async (req, res) => {
  try {
    const { aadhar_image } = req.body;
    if (!aadhar_image) return res.status(400).json({ error: "Aadhar image is required" });
    const extractionResult = await extractPatientDataFromAadhar(aadhar_image);
    res.json(extractionResult);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get("/api/capture-frame", (req, res) => {
  exec(`python3 ${path.join(__dirname, "utils", "camera.py")}`, (error, stdout, stderr) => {
    if (error) {
      console.error("Python error:", error);
      return res.status(500).json({ error: "Failed to capture frame" });
    }
    res.json({ frame: stdout.trim() });
  });
});

// --- Define Model Associations ---
const defineAssociations = () => {
  Patient.hasMany(Screening, { foreignKey: 'patientId' });
  Screening.belongsTo(Patient, { foreignKey: 'patientId' });

  Patient.hasMany(HistoricalData, { foreignKey: 'patientId', as: 'medical_history' });
  HistoricalData.belongsTo(Patient, { foreignKey: 'patientId' });

  Screening.hasOne(HistoricalData, { foreignKey: 'screeningId' });
  HistoricalData.belongsTo(Screening, { foreignKey: 'screeningId' });
  
  User.hasMany(Screening, { foreignKey: 'userId' });
  Screening.belongsTo(User, { foreignKey: 'userId' });
  
  console.log("Sequelize associations defined.");
};

// --- Start the Server and Sync the Database ---
const startServer = async () => {
  try {
    defineAssociations();
    await sequelize.sync({ alter: true });
    console.log('PostgreSQL database synced successfully.');

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error('Unable to start server or sync database:', error);
  }
};

startServer();