// import { fileURLToPath } from 'url';
// import { dirname } from 'path';
// import mongoose from 'mongoose';
// import fs from 'fs';
// import path from 'path';
// import { execSync } from 'child_process';
// import crypto from 'crypto';
// import os from 'os';

// // Create __dirname equivalent
// const __filename = fileURLToPath(import.meta.url);
// const __dirname = dirname(__filename);

// const screeningSchema = new mongoose.Schema({
//   screening_id: {
//     type: String,
//     required: true,
//     default: () => new mongoose.Types.ObjectId().toString()
//   },
//   patient_id: {
//     type: String,
//     required: true,
//     ref: 'Patient'
//   },
//   image_path: {
//     type: String,
//     required: true
//   },
//   hemoglobin_value: {
//     type: Number,
//     default: 14.0
//   },
//   anemia_classification: {
//     type: Boolean,
//     default: false
//   },
//   confidence_score: {
//     type: Number,
//     default: 0.0
//   },
//   timestamp: {
//     type: Date,
//     default: Date.now
//   },
//   operator_id: {
//     type: String,
//     required: true,
//     ref: 'User'
//   },
//   quality_metrics: {
//     is_blurry: Boolean,
//     variance: Number,
//     is_bright: Boolean,
//     mean_brightness: Number
//   }
// }, {
//   timestamps: false
// });

// // Define all indexes explicitly to avoid duplicates
// screeningSchema.index({ screening_id: 1 }, { unique: true });
// screeningSchema.index({ patient_id: 1 });
// screeningSchema.index({ operator_id: 1 });

// class ScreeningClass {
//   static async createScreening({ patientId, imageData, operatorId }) {
//     const patient = await mongoose.model('Patient').findOne({ patient_id: patientId });
//     if (!patient) {
//       throw new Error("Patient not found");
//     }
//     const screening = new this({
//       patient_id: patientId,
//       image_path: imageData,
//       operator_id: operatorId,
//       timestamp: new Date()
//     });
//     await screening.save();
//     return screening;
//   }

//   static async getScreening(screeningId) {
//     const screening = await this.findOne({ screening_id: screeningId });
//     if (!screening) {
//       throw new Error("Screening not found");
//     }
//     return screening;
//   }

//   // Create a temporary directory for our processing
//   static _createTempDir() {
//     const tempDir = path.join(os.tmpdir(), `screening_${crypto.randomBytes(8).toString('hex')}`);
//     if (!fs.existsSync(tempDir)) {
//       fs.mkdirSync(tempDir, { recursive: true });
//     }
//     return tempDir;
//   }

//   // Remove the temporary directory and all its contents
//   static _cleanupTempDir(dirPath) {
//     if (fs.existsSync(dirPath)) {
//       const files = fs.readdirSync(dirPath);
//       for (const file of files) {
//         fs.unlinkSync(path.join(dirPath, file));
//       }
//       fs.rmdirSync(dirPath);
//     }
//   }

//   // Save base64 data to a file
//   static _saveBase64ToFile(base64Data, filePath) {
//     // Remove data:image/X;base64, prefix if present
//     const base64Image = base64Data.replace(/^data:image\/\w+;base64,/, "");
//     fs.writeFileSync(filePath, base64Image, 'base64');
//     return filePath;
//   }

//   static async _checkImageQuality(imageBase64) {
//     // Create temp directory
//     const tempDir = this._createTempDir();

//     try {
//       // Save image to temp file
//       const imagePath = path.join(tempDir, 'input_image.jpg');
//       this._saveBase64ToFile(imageBase64, imagePath);

//       const script = `
// import cv2
// import numpy as np
// import json
// import sys

// def is_blurry(image_path, threshold=1):
//     image = cv2.imread(image_path)
//     if image is None:
//         raise ValueError("Could not read image")
//     gray_image = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
//     laplacian_var = cv2.Laplacian(gray_image, cv2.CV_64F).var()
//     return laplacian_var < threshold, laplacian_var

// def is_image_bright_lab(image, brightness_threshold=70):
//     lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
//     L_channel = lab[:, :, 0]  # Lightness channel (0-255)
//     mean_L = np.mean(L_channel)
//     return mean_L > brightness_threshold, mean_L



// def check_image_quality(image_path):
//     image = cv2.imread(image_path)
//     if image is None:
//         raise ValueError("Could not read image")

//     is_blur, variance = is_blurry(image_path)
//     is_bright_lab, mean_L = is_image_bright_lab(image)

//     return {
//         "isBlurry": bool(is_blur),
//         "variance": float(variance),
//         "isBrightLab": bool(is_bright_lab),
//         "meanBrightnessLab": float(mean_L),
//     }

// try:
//     # Read image from path provided as argument
//     image_path = sys.argv[1]
//     result = check_image_quality(image_path)
//     print(json.dumps(result))
// except Exception as e:
//     print(json.dumps({"error": str(e)}))
// `;

//       const scriptPath = path.join(tempDir, 'quality_check.py');
//       fs.writeFileSync(scriptPath, script);

//       const result = execSync(`python3 ${scriptPath} "${imagePath}"`, { encoding: 'utf-8' });
//       const parsedResult = JSON.parse(result);

//       if (parsedResult.error) {
//         throw new Error(`Quality check failed: ${parsedResult.error}`);
//       }

//       return parsedResult;
//     } finally {
//       // Clean up temp directory
//       this._cleanupTempDir(tempDir);
//     }
//   }

//   static async _cropImage(imageBase64) {
//     // Create temp directory
//     const tempDir = this._createTempDir();

//     try {
//       // Save image to temp file
//       const imagePath = path.join(tempDir, 'input_image.jpg');
//       this._saveBase64ToFile(imageBase64, imagePath);

//       const script = `
// import cv2
// import numpy as np
// import json
// import base64
// import sys

// def asymmetric_crop(image_path, size=640):
//     image = cv2.imread(image_path)
//     if image is None:
//         raise ValueError("Could not read image")

//     height, width = image.shape[:2]

//     if width < size or height < size:
//         raise ValueError(f"Image is too small to crop a {size}x{size} square.")

//     excess_w = width - size
//     excess_h = height - size

//     left = int(excess_w * 0.47)
//     right = left + size
//     top = int(excess_h * 0.45)
//     bottom = top + size

//     cropped = image[top:bottom, left:right]

//     # Return the cropped image as base64
//     _, buffer = cv2.imencode('.jpg', cropped)
//     cropped_base64 = base64.b64encode(buffer).decode('utf-8')

//     return cropped_base64

// try:
//     # Read image from path provided as argument
//     image_path = sys.argv[1]

//     cropped_image_b64 = asymmetric_crop(image_path)

//     result = {
//         "success": True,
//         "cropped_image": cropped_image_b64
//     }
//     print(json.dumps(result))
// except Exception as e:
//     print(json.dumps({"error": str(e)}))
// `;

//       const scriptPath = path.join(tempDir, 'crop_image.py');
//       fs.writeFileSync(scriptPath, script);

//       const result = execSync(`python3 ${scriptPath} "${imagePath}"`, { encoding: 'utf-8' });
//       const parsedResult = JSON.parse(result);

//       if (parsedResult.error) {
//         throw new Error(`Image cropping failed: ${parsedResult.error}`);
//       }

//       return parsedResult;
//     } finally {
//       // Clean up temp directory
//       this._cleanupTempDir(tempDir);
//     }
//   }

//   static async _runSegmentation(croppedImagePath) {
//     // Create temp directory for segmentation
//     const tempDir = this._createTempDir();

//     try {
//       const onnxModelPath = path.join(__dirname, "segmentation_model.onnx");

//       const script = `
// import onnxruntime as ort
// import numpy as np
// import cv2
// import json
// import base64
// import sys
// import albumentations as A
// from albumentations.pytorch import ToTensorV2
// from skimage import measure

// def preprocess(image, target_size=(320, 320)):
//     # Original image for segmentation output
//     original_cropped = image.copy()

//     transform = A.Compose([
//         A.Resize(*target_size),
//         A.Normalize(mean=(0.485, 0.456, 0.406), std=(0.229, 0.224, 0.225)),
//         ToTensorV2()
//     ])

//     transformed = transform(image=image)
//     return original_cropped, transformed['image'].unsqueeze(0).numpy()

// def filter_conjunctiva(mask, original_image):
//     binary_mask = mask > 0
//     labeled_mask, num_features = measure.label(binary_mask, return_num=True)

//     if num_features == 0:
//         return mask

//     region_props = measure.regionprops(labeled_mask)
//     height = mask.shape[0]
//     position_mask = np.zeros_like(mask)

//     for region in region_props:
//         centroid_y = region.centroid[0]
//         if centroid_y <= 0.6 * height:
//             position_mask[labeled_mask == region.label] = 255

//     return position_mask if np.sum(position_mask) > 0 else mask

// def create_segmented_image(original_image, filtered_mask):
//     # Create pixel-wise segmented image (keep original colors where mask is active, white elsewhere)
//     segmented = original_image.copy()
//     binary_mask = filtered_mask > 0
//     segmented[~binary_mask] = [255, 255, 255]  # Set non-conjunctiva areas to white

//     # Convert back to BGR for OpenCV encoding
//     segmented_bgr = cv2.cvtColor(segmented, cv2.COLOR_RGB2BGR)

//     # Convert to base64
//     _, buffer = cv2.imencode('.jpg', segmented_bgr)
//     segmented_base64 = base64.b64encode(buffer).decode('utf-8')

//     coverage = np.sum(filtered_mask > 0) / filtered_mask.size * 100
//     return segmented_base64, coverage

// try:
//     # Get file paths from command line arguments
//     model_path = sys.argv[1]
//     image_path = sys.argv[2]

//     # Load the model
//     session = ort.InferenceSession(model_path)
//     input_name = session.get_inputs()[0].name
//     output_name = session.get_outputs()[0].name

//     # Load image
//     image = cv2.imread(image_path)
//     if image is None:
//         raise ValueError("Could not read image")

//     # Convert BGR to RGB (OpenCV loads as BGR)
//     image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)

//     original_cropped, input_tensor = preprocess(image, target_size=(320, 320))

//     # Run inference
//     output = session.run([output_name], {input_name: input_tensor.astype(np.float32)})[0]

//     # Post-process
//     binary_mask = (output.squeeze() > 0.5).astype(np.uint8) * 255
//     binary_mask = cv2.resize(binary_mask, (original_cropped.shape[1], original_cropped.shape[0]), 
//                       interpolation=cv2.INTER_NEAREST)

//     # Apply position filtering
//     filtered_mask = filter_conjunctiva(binary_mask, original_cropped)

//     # Create segmented image
//     segmented_base64, coverage = create_segmented_image(original_cropped, filtered_mask)

//     result = {
//         "success": True,
//         "segmented": segmented_base64,
//         "coverage": coverage
//     }
//     print(json.dumps(result))
// except Exception as e:
//     print(json.dumps({"error": str(e)}))
// `;

//       const scriptPath = path.join(tempDir, 'segmentation.py');
//       fs.writeFileSync(scriptPath, script);

//       const result = execSync(
//         `python3 ${scriptPath} "${onnxModelPath}" "${croppedImagePath}"`,
//         { encoding: 'utf-8', maxBuffer: 50 * 1024 * 1024 }
//       );
//       const parsedResult = JSON.parse(result);

//       if (parsedResult.error) {
//         throw new Error(`Segmentation failed: ${parsedResult.error}`);
//       }

//       return parsedResult;
//     } finally {
//       // Clean up temp directory
//       this._cleanupTempDir(tempDir);
//     }
//   }

//   static async processScreening(screeningId, userId) {
//     // Create a temp directory for the entire processing pipeline
//     const tempDir = this._createTempDir();

//     try {
//       const screening = await this.findOne({ screening_id: screeningId });
//       if (!screening) {
//         throw new Error("Screening not found");
//       }

//       // 1. Quality Check directly from base64 image
//       const qualityResult = await this._checkImageQuality(screening.image_path);
//       screening.quality_metrics = qualityResult;

//       if (qualityResult.isBlurry || !qualityResult.isBrightLab) {
//         throw new Error(qualityResult.isBlurry
//           ? "The image is not clear enough for accurate analysis. Please upload a clearer image."
//           : "The image is not bright enough for accurate analysis. Please upload a brighter image.");
//       }

//       // 2. Image Cropping directly from base64 image
//       const cropResult = await this._cropImage(screening.image_path);
//       const croppedImageBase64 = cropResult.cropped_image;

//       // Save the cropped image to a temporary file
//       const croppedImagePath = path.join(tempDir, 'cropped_image.jpg');
//       this._saveBase64ToFile(`data:image/jpeg;base64,${croppedImageBase64}`, croppedImagePath);

//       // 3. Run Segmentation on the saved cropped image file
//       const segmentationResult = await this._runSegmentation(croppedImagePath);

//       // Update screening results
//       screening.hemoglobin_value = (Math.random() * 5 + 10).toFixed(1);
//       screening.anemia_classification = screening.hemoglobin_value < 12.0;
//       screening.confidence_score = segmentationResult.coverage / 100;
//       await screening.save();

//       // Get historical data
//       let historicalData = null;
//       const previousScreening = await this.findOne({
//         patient_id: screening.patient_id,
//         screening_id: { $ne: screeningId }
//       }).sort({ timestamp: -1 });

//       if (previousScreening) {
//         historicalData = {
//           previous_hb_value: previousScreening.hemoglobin_value,
//           measurement_date: previousScreening.timestamp
//         };
//       }

//       // Create data URI for the cropped image
//       const croppedImageDataUri = `data:image/jpeg;base64,${croppedImageBase64}`;

//       return {
//         success: true,
//         screening: {
//           screening_id: screening.screening_id,
//           patient_id: screening.patient_id,
//           hemoglobin_value: screening.hemoglobin_value,
//           anemia_classification: screening.anemia_classification,
//           confidence_score: screening.confidence_score,
//           timestamp: screening.timestamp,
//           quality_metrics: screening.quality_metrics
//         },
//         historicalData,
//         images: {
//           original: screening.image_path,
//           cropped: croppedImageDataUri,
//           segmented: `data:image/jpeg;base64,${segmentationResult.segmented}`
//         }
//       };

//     } catch (error) {
//       console.error("Screening processing failed:", error);
//       throw error;
//     } finally {
//       // Clean up the main temp directory and all its contents
//       this._cleanupTempDir(tempDir);
//     }
//   }

//   static async processImage(imageData, userId) {
//     // Create a temp directory for the entire processing pipeline
//     const tempDir = this._createTempDir();

//     try {
//       // 1. Quality Check directly from base64 image
//       const qualityResult = await this._checkImageQuality(imageData);

//       if (qualityResult.isBlurry || !qualityResult.isBrightLab) {
//         throw new Error(qualityResult.isBlurry
//           ? "The image is not clear enough for accurate analysis. Please upload a clearer image."
//           : "The image is not bright enough for accurate analysis. Please upload a brighter image.");
//       }

//       // 2. Image Cropping directly from base64 image
//       const cropResult = await this._cropImage(imageData);
//       const croppedImageBase64 = cropResult.cropped_image;

//       // Save the cropped image to a temporary file
//       const croppedImagePath = path.join(tempDir, 'cropped_image.jpg');
//       this._saveBase64ToFile(`data:image/jpeg;base64,${croppedImageBase64}`, croppedImagePath);

//       // 3. Run Segmentation on the saved cropped image file
//       const segmentationResult = await this._runSegmentation(croppedImagePath);

//       // Create a data URI for the cropped image
//       const croppedImageDataUri = `data:image/jpeg;base64,${croppedImageBase64}`;

//       return {
//         success: true,
//         qualityMetrics: qualityResult,
//         images: {
//           original: imageData,
//           cropped: croppedImageDataUri,
//           segmented: `data:image/jpeg;base64,${segmentationResult.segmented}`
//         },
//         coverage: segmentationResult.coverage
//       };

//     } catch (error) {
//       console.error("Image processing failed:", error);
//       throw error;
//     } finally {
//       // Clean up the main temp directory and all its contents
//       this._cleanupTempDir(tempDir);
//     }
//   }
// }

// screeningSchema.loadClass(ScreeningClass);

// const Screening = mongoose.model("Screening", screeningSchema);
// export default Screening;



// file: models/Screening.js

import { DataTypes, Op } from 'sequelize';
import sequelize from '../config/database.js'; // The central connection
import Patient from './Patient.js'; // Import the Sequelize Patient model
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import crypto from 'crypto';
import os from 'os';

// Create __dirname equivalent for finding the ONNX model
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const Screening = sequelize.define('Screening', {
  screening_id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    allowNull: false,
    unique: true,
  },
  // The 'patientId' and 'userId' foreign keys will be added by associations
  // We'll store the full base64 string in the database for simplicity
  image_data: {
    type: DataTypes.TEXT, // TEXT type can store long base64 strings
    allowNull: false,
  },
  hemoglobin_value: {
    type: DataTypes.FLOAT,
    defaultValue: 14.0,
  },
  anemia_classification: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
  confidence_score: {
    type: DataTypes.FLOAT,
    defaultValue: 0.0,
  },
  // Sequelize's 'createdAt' column replaces 'timestamp'
  quality_metrics: {
    type: DataTypes.JSONB, // Use JSONB for structured data in PostgreSQL
    defaultValue: {},
  },
}, {
  timestamps: true, // Use createdAt and updatedAt
});

// --- Static Methods attached directly to the Model ---

Screening.createScreening = async function ({ patientId, imageData, operatorId }) {
  const patient = await Patient.findOne({ where: { patient_id: patientId } });
  if (!patient) {
    throw new Error("Patient not found");
  }

  // Sequelize uses the model's actual primary key (id) for associations
  const screening = await this.create({
    patientId: patient.id,
    userId: operatorId, // Assumes operatorId is the User's primary key `id`
    image_data: imageData,
  });

  return screening;
};

Screening.getScreening = async function (screeningId) {
  const screening = await this.findOne({ where: { screening_id: screeningId } });
  if (!screening) {
    throw new Error("Screening not found");
  }
  return screening;
};

// --- Helper methods for Python execution (no changes needed here) ---
Screening._createTempDir = function () {
  const tempDir = path.join(os.tmpdir(), `screening_${crypto.randomBytes(8).toString('hex')}`);
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }
  return tempDir;
};

Screening._cleanupTempDir = function (dirPath) {
  if (fs.existsSync(dirPath)) {
    fs.rmSync(dirPath, { recursive: true, force: true });
  }
};

Screening._saveBase64ToFile = function (base64Data, filePath) {
  const base64Image = base64Data.replace(/^data:image\/\w+;base64,/, "");
  fs.writeFileSync(filePath, base64Image, 'base64');
  return filePath;
};

 
// --- Python execution methods (no changes needed here) ---
Screening._checkImageQuality = async function (imageBase64) {
  // Create temp directory
  const tempDir = this._createTempDir();

  try {
    // Save image to temp file
    const imagePath = path.join(tempDir, 'input_image.jpg');
    this._saveBase64ToFile(imageBase64, imagePath);

    const script = `
import cv2
import numpy as np
import json
import sys

def is_blurry(image_path, threshold=1):
    image = cv2.imread(image_path)
    if image is None:
        raise ValueError("Could not read image")
    gray_image = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    laplacian_var = cv2.Laplacian(gray_image, cv2.CV_64F).var()
    return laplacian_var < threshold, laplacian_var

def is_image_bright_lab(image, brightness_threshold=70):
    lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
    L_channel = lab[:, :, 0]  # Lightness channel (0-255)
    mean_L = np.mean(L_channel)
    return mean_L > brightness_threshold, mean_L



def check_image_quality(image_path):
    image = cv2.imread(image_path)
    if image is None:
        raise ValueError("Could not read image")

    is_blur, variance = is_blurry(image_path)
    is_bright_lab, mean_L = is_image_bright_lab(image)

    return {
        "isBlurry": bool(is_blur),
        "variance": float(variance),
        "isBrightLab": bool(is_bright_lab),
        "meanBrightnessLab": float(mean_L),
    }

try:
    # Read image from path provided as argument
    image_path = sys.argv[1]
    result = check_image_quality(image_path)
    print(json.dumps(result))
except Exception as e:
    print(json.dumps({"error": str(e)}))
`;

    const scriptPath = path.join(tempDir, 'quality_check.py');
    fs.writeFileSync(scriptPath, script);

    const result = execSync(`python3 ${scriptPath} "${imagePath}"`, { encoding: 'utf-8' });
    const parsedResult = JSON.parse(result);

    if (parsedResult.error) {
      throw new Error(`Quality check failed: ${parsedResult.error}`);
    }

    return parsedResult;
  } finally {
    // Clean up temp directory
    this._cleanupTempDir(tempDir);
  }

  // This entire method and its Python script can remain IDENTICAL
  // ... (code from your original file) ...
  // NOTE: For brevity, I am omitting the large script blocks.
  // Copy the entire method from your original file.
};

Screening._cropImage = async function (imageBase64) {
  // Create temp directory
  const tempDir = this._createTempDir();

  try {
    // Save image to temp file
    const imagePath = path.join(tempDir, 'input_image.jpg');
    this._saveBase64ToFile(imageBase64, imagePath);

    const script = `
import cv2
import numpy as np
import json
import base64
import sys

def asymmetric_crop(image_path, size=640):
    image = cv2.imread(image_path)
    if image is None:
        raise ValueError("Could not read image")
        
    height, width = image.shape[:2]

    if width < size or height < size:
        raise ValueError(f"Image is too small to crop a {size}x{size} square.")

    excess_w = width - size
    excess_h = height - size

    left = int(excess_w * 0.47)
    right = left + size
    top = int(excess_h * 0.45)
    bottom = top + size

    cropped = image[top:bottom, left:right]
    
    # Return the cropped image as base64
    _, buffer = cv2.imencode('.jpg', cropped)
    cropped_base64 = base64.b64encode(buffer).decode('utf-8')
    
    return cropped_base64

try:
    # Read image from path provided as argument
    image_path = sys.argv[1]
    
    cropped_image_b64 = asymmetric_crop(image_path)
    
    result = {
        "success": True,
        "cropped_image": cropped_image_b64
    }
    print(json.dumps(result))
except Exception as e:
    print(json.dumps({"error": str(e)}))
`;

    const scriptPath = path.join(tempDir, 'crop_image.py');
    fs.writeFileSync(scriptPath, script);

    const result = execSync(`python3 ${scriptPath} "${imagePath}"`, { encoding: 'utf-8' });
    const parsedResult = JSON.parse(result);

    if (parsedResult.error) {
      throw new Error(`Image cropping failed: ${parsedResult.error}`);
    }

    return parsedResult;
  } finally {
    // Clean up temp directory
    this._cleanupTempDir(tempDir);
  }

  // This entire method and its Python script can remain IDENTICAL
  // ... (code from your original file) ...
};

Screening._runSegmentation = async function (croppedImagePath) {
  // Create temp directory for segmentation
  const tempDir = this._createTempDir();

  try {
    const onnxModelPath = path.join(__dirname, "segmentation_model.onnx");

    const script = `
import onnxruntime as ort
import numpy as np
import cv2
import json
import base64
import sys
import albumentations as A
from albumentations.pytorch import ToTensorV2
from skimage import measure

def preprocess(image, target_size=(320, 320)):
    # Original image for segmentation output
    original_cropped = image.copy()
    
    transform = A.Compose([
        A.Resize(*target_size),
        A.Normalize(mean=(0.485, 0.456, 0.406), std=(0.229, 0.224, 0.225)),
        ToTensorV2()
    ])
    
    transformed = transform(image=image)
    return original_cropped, transformed['image'].unsqueeze(0).numpy()

def filter_conjunctiva(mask, original_image):
    binary_mask = mask > 0
    labeled_mask, num_features = measure.label(binary_mask, return_num=True)
    
    if num_features == 0:
        return mask
    
    region_props = measure.regionprops(labeled_mask)
    height = mask.shape[0]
    position_mask = np.zeros_like(mask)
    
    for region in region_props:
        centroid_y = region.centroid[0]
        if centroid_y <= 0.6 * height:
            position_mask[labeled_mask == region.label] = 255
    
    return position_mask if np.sum(position_mask) > 0 else mask

def create_segmented_image(original_image, filtered_mask):
    # Create pixel-wise segmented image (keep original colors where mask is active, white elsewhere)
    segmented = original_image.copy()
    binary_mask = filtered_mask > 0
    segmented[~binary_mask] = [255, 255, 255]  # Set non-conjunctiva areas to white
    
    # Convert back to BGR for OpenCV encoding
    segmented_bgr = cv2.cvtColor(segmented, cv2.COLOR_RGB2BGR)

    # Convert to base64
    _, buffer = cv2.imencode('.jpg', segmented_bgr)
    segmented_base64 = base64.b64encode(buffer).decode('utf-8')
    
    coverage = np.sum(filtered_mask > 0) / filtered_mask.size * 100
    return segmented_base64, coverage

try:
    # Get file paths from command line arguments
    model_path = sys.argv[1]
    image_path = sys.argv[2]
    
    # Load the model
    session = ort.InferenceSession(model_path)
    input_name = session.get_inputs()[0].name
    output_name = session.get_outputs()[0].name

    # Load image
    image = cv2.imread(image_path)
    if image is None:
        raise ValueError("Could not read image")
    
    # Convert BGR to RGB (OpenCV loads as BGR)
    image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
    
    original_cropped, input_tensor = preprocess(image, target_size=(320, 320))
    
    # Run inference
    output = session.run([output_name], {input_name: input_tensor.astype(np.float32)})[0]
    
    # Post-process
    binary_mask = (output.squeeze() > 0.5).astype(np.uint8) * 255
    binary_mask = cv2.resize(binary_mask, (original_cropped.shape[1], original_cropped.shape[0]), 
                      interpolation=cv2.INTER_NEAREST)
    
    # Apply position filtering
    filtered_mask = filter_conjunctiva(binary_mask, original_cropped)
    
    # Create segmented image
    segmented_base64, coverage = create_segmented_image(original_cropped, filtered_mask)
    
    result = {
        "success": True,
        "segmented": segmented_base64,
        "coverage": coverage
    }
    print(json.dumps(result))
except Exception as e:
    print(json.dumps({"error": str(e)}))
`;

    const scriptPath = path.join(tempDir, 'segmentation.py');
    fs.writeFileSync(scriptPath, script);

    const result = execSync(
      `python3 ${scriptPath} "${onnxModelPath}" "${croppedImagePath}"`,
      { encoding: 'utf-8', maxBuffer: 50 * 1024 * 1024 }
    );
    const parsedResult = JSON.parse(result);

    if (parsedResult.error) {
      throw new Error(`Segmentation failed: ${parsedResult.error}`);
    }

    return parsedResult;
  } finally {
    // Clean up temp directory
    this._cleanupTempDir(tempDir);
  }

  // This entire method and its Python script can remain IDENTICAL
  // ... (code from your original file) ...
};

// --- Main Processing Logic (with Sequelize updates) ---
Screening.processScreening = async function (screeningId, userId) {
  const tempDir = this._createTempDir();
  try {
    const screening = await this.findOne({ where: { screening_id: screeningId } });
    if (!screening) throw new Error("Screening not found");

    // 1. Quality Check
    const qualityResult = await this._checkImageQuality(screening.image_data);
    screening.quality_metrics = qualityResult;

    if (qualityResult.isBlurry || !qualityResult.isBrightLab) {
      // Save the failed quality check before throwing an error
      await screening.save();
      throw new Error(qualityResult.isBlurry ? "Image is too blurry." : "Image is not bright enough.");
    }

    // 2. Cropping
    const cropResult = await this._cropImage(screening.image_data);
    const croppedImageBase64 = cropResult.cropped_image;
    const croppedImagePath = path.join(tempDir, 'cropped_image.jpg');
    this._saveBase64ToFile(`data:image/jpeg;base64,${croppedImageBase64}`, croppedImagePath);

    // 3. Segmentation
    const segmentationResult = await this._runSegmentation(croppedImagePath);

    // Update screening results using the Sequelize instance
    screening.hemoglobin_value = (Math.random() * 5 + 10).toFixed(1);
    screening.anemia_classification = screening.hemoglobin_value < 12.0;
    screening.confidence_score = segmentationResult.coverage / 100;

    await screening.save(); // Save all changes to the database

    // Get historical data using Sequelize
    const previousScreening = await this.findOne({
      where: {
        patientId: screening.patientId, // Use the foreign key 'patientId'
        screening_id: { [Op.ne]: screeningId } // Op.ne is 'not equal'
      },
      order: [['createdAt', 'DESC']]
    });

    let historicalData = null;
    if (previousScreening) {
      historicalData = {
        previous_hb_value: previousScreening.hemoglobin_value,
        measurement_date: previousScreening.createdAt
      };
    }

    const croppedImageDataUri = `data:image/jpeg;base64,${croppedImageBase64}`;

    return {
      success: true,
      screening: screening.toJSON(), // Return a plain object
      historicalData,
      images: {
        original: screening.image_data,
        cropped: croppedImageDataUri,
        segmented: `data:image/jpeg;base64,${segmentationResult.segmented}`
      }
    };
  } catch (error) {
    console.error("Screening processing failed:", error);
    throw error;
  } finally {
    this._cleanupTempDir(tempDir);
  }
};

Screening.processImage = async function (imageData, userId) {
  // This entire method can remain IDENTICAL as it does not interact with the database.
  // ... (code from your original file) ...
};

// ** VERY IMPORTANT **
// For brevity, the large Python script blocks inside _checkImageQuality, _cropImage, and _runSegmentation
// have been omitted. You must copy and paste the full methods from your original file into this new file.
// The logic inside those methods does not need to change.

export default Screening;