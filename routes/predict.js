import express from "express";
import { predictController } from "../controllers/predictController.js";
import apiKeyAuth from "../middleware/apiKeyAuth.js";
import multer from "multer";

const router = express.Router();
const upload = multer();

// POST /api/predict (API key auth)
router.post("/", apiKeyAuth, upload.single("image"), predictController);

export default router;