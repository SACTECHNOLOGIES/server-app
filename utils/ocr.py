from flask import Flask, render_template, request, jsonify
import os
import cv2
import numpy as np
import re
import pytesseract
from PIL import Image
import uuid
import base64
from werkzeug.utils import secure_filename

app = Flask(__name__)
app.config['UPLOAD_FOLDER'] = 'uploads'
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024  # 16 MB max upload
app.config['ALLOWED_EXTENSIONS'] = {'png', 'jpg', 'jpeg'}

# Create uploads folder if it doesn't exist
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in app.config['ALLOWED_EXTENSIONS']

def preprocess_image(image_path):
    """Preprocess the image to improve OCR results with multiple techniques"""
    # Read image using OpenCV
    image = cv2.imread(image_path)

    # Convert to grayscale
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)

    # Create multiple processed versions
    results = []

    # Version 1: Basic threshold
    _, binary = cv2.threshold(gray, 150, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    results.append(("binary", binary))

    # Version 2: Adaptive threshold
    adaptive = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 11, 2)
    results.append(("adaptive", adaptive))

    # Version 3: Denoised
    denoised = cv2.fastNlMeansDenoising(gray, None, 10, 7, 21)
    _, denoised_binary = cv2.threshold(denoised, 150, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    results.append(("denoised", denoised_binary))

    # Version 4: Increased contrast
    alpha = 1.5  # Contrast control
    beta = 0     # Brightness control
    contrast_img = cv2.convertScaleAbs(gray, alpha=alpha, beta=beta)
    _, contrast_binary = cv2.threshold(contrast_img, 150, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    results.append(("contrast", contrast_binary))

    # Save all versions
    processed_images = []
    for label, img in results:
        processed_path = f"{os.path.splitext(image_path)[0]}_{label}.jpg"
        cv2.imwrite(processed_path, img)
        processed_images.append(processed_path)

    return processed_images

def extract_aadhaar_number(text):
    """Extract the 12-digit Aadhaar number using regex"""
    # Look for 12 digits with optional spaces or dashes
    pattern = r'\d{4}\s?\d{4}\s?\d{4}|\d{4}-\d{4}-\d{4}'
    matches = re.findall(pattern, text)
    if matches:
        # Remove any spaces or dashes to normalize
        aadhaar_number = re.sub(r'[\s-]', '', matches[0])
        # Verify it's a 12-digit number
        if len(aadhaar_number) == 12 and aadhaar_number.isdigit():
            return aadhaar_number

    # Try alternative pattern for misread numbers
    alt_pattern = r'\d{11,13}'  # Look for approximately 12 digits (allowing for 1 digit error)
    alt_matches = re.findall(alt_pattern, text)
    for match in alt_matches:
        if len(match) >= 11 and len(match) <= 13:  # Close to 12 digits
            return match[:12] if len(match) > 12 else match  # Truncate or return as is

    return None

def extract_name(text):
    """Extract name from the Aadhaar card text with improved generic patterns"""

    # Check if we have any text to process
    if not text or text.isspace():
        return None

    # Clean the text: normalize whitespace but keep line breaks intact for line-by-line analysis
    text = re.sub(r' +', ' ', text)
    lines = text.split('\n')

    # Print lines for debugging - remove in production
    print("DEBUG: All lines:")
    for i, line in enumerate(lines):
        print(f"{i}: '{line.strip()}'")

     # Expanded list of common Indian surnames (including more South Indian surnames)
    common_surnames = [
        # North Indian surnames
        'agarwal', 'aggarwal', 'singh', 'kumar', 'sharma', 'patel', 'gupta', 'jain',
        'shah', 'verma', 'mishra', 'yadav', 'pandey', 'bansal', 'bhatia', 'chopra',
        'arora', 'malhotra', 'kapoor', 'khanna', 'mehta', 'bajaj', 'chauhan', 'trivedi',
        'choudhary', 'chowdhury', 'sinha', 'saxena', 'das', 'sen', 'bose', 'chatterjee',
        'banerjee', 'mukherjee', 'roy', 'ganguly',

        # South Indian surnames - Tamil Nadu
        'iyer', 'iyengar', 'mudaliar', 'pillai', 'nadar', 'chettiar', 'gounder', 'thevar',
        'nayar', 'reddiar', 'subramaniam', 'krishnan', 'sundaram', 'vasudevan', 'raja',

        # South Indian surnames - Kerala
        'menon', 'nair', 'kurup', 'namboothiri', 'tharakan', 'varma', 'varghese',
        'eapen', 'kurian', 'thomas', 'abraham', 'philip', 'mathew', 'john', 'george',

        # South Indian surnames - Karnataka
        'gowda', 'hegde', 'shetty', 'rao', 'kamath', 'acharya', 'bhat', 'pai',
        'prabhu', 'nayak', 'kulkarni', 'desai', 'joshi', 'patil', 'bhandari',

        # South Indian surnames - Andhra Pradesh & Telangana
        'reddy', 'naidu', 'raju', 'goud', 'varma', 'chowdary', 'setty', 'prasad',
        'devi', 'murthy', 'rao', 'achari', 'sastry', 'vemula', 'cherukuri'
    ]
    # Words that indicate a line is NOT a name (filter these out)
    non_name_indicators = ['issue', 'date', 'address', 'dob', 'gender', 'male',
                          'female', 'government', 'india', 'card', 'unique',
                          'identification', 'authority', 'uidai', 'year', 'birth']

    # First priority: Find properly formatted standalone names
    # This targets perfectly formatted names like "Mehul Agarwal" on their own line
    for line in lines:
        line = line.strip()

        # Skip short lines, long lines, or lines with digits
        if len(line) < 5 or len(line) > 40 or re.search(r'\d', line):
            continue

        # Skip lines containing known non-name indicators
        if any(word.lower() in line.lower() for word in non_name_indicators):
            continue

        # Check for properly formatted names (2-3 words, properly capitalized)
        if re.match(r'^([A-Z][a-z]+\s+[A-Z][a-z]+)(\s+[A-Z][a-z]+)?$', line):
            # Strong match: contains a common Indian surname
            if any(surname in line.lower() for surname in common_surnames):
                return line
            # Still good match: properly formatted full name
            elif ' ' in line and len(line.split()) >= 2:
                return line

    # Second priority: Look for explicitly labeled names
    labeled_patterns = [
        r'Name\s?:?\s?([A-Za-z\s]+?)(?:\n|DOB|Year|Date|Male|Female|$)',
        r'नाम\s?:?\s?([A-Za-z\s]+?)(?:\n|DOB|Year|Date|Male|Female|$)',
        r'(?:To|Tu)[\s:]+([A-Za-z\s]+?)(?:\n|DOB|Year|Date|Male|Female|$)',
    ]

    for pattern in labeled_patterns:
        matches = re.search(pattern, text, re.IGNORECASE | re.MULTILINE)
        if matches:
            name = matches.group(1).strip()
            # Basic validation - single line result only
            if (len(name) > 3 and len(name) < 50 and ' ' in name and
                not re.search(r'\d', name) and '\n' not in name and
                not any(word.lower() in name.lower() for word in non_name_indicators)):
                return name

    # Third priority: Look for "Government of India" followed by a clean name
    for i, line in enumerate(lines):
        if re.search(r'Government of India|GOVERNMENT OF INDIA', line, re.IGNORECASE):
            # Check next line (most common position)
            if i + 1 < len(lines):
                next_line = lines[i + 1].strip()
                # Skip lines with non-name indicators or digits
                if any(word.lower() in next_line.lower() for word in non_name_indicators) or re.search(r'\d', next_line):
                    pass  # Skip but continue checking the line after
                elif len(next_line) > 3 and len(next_line) < 50 and ' ' in next_line:
                    return next_line

            # Sometimes the name is on the line after next
            if i + 2 < len(lines):
                next_next_line = lines[i + 2].strip()
                if (len(next_next_line) > 3 and len(next_next_line) < 40 and
                    ' ' in next_next_line and not re.search(r'\d', next_next_line) and
                    not any(word.lower() in next_next_line.lower() for word in non_name_indicators)):
                    return next_next_line

    # Fourth priority: Look for capitalized word pairs that could be names - SINGLE LINES ONLY
    for line in lines:
        line = line.strip()

        # Skip if line has indicators it's not a name
        if any(word.lower() in line.lower() for word in non_name_indicators):
            continue

        # Find capitalized word pairs in this line only
        name_matches = re.findall(r'([A-Z][a-z]+\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)', line)
        if name_matches:
            candidate = name_matches[0]
            if len(candidate) > 5 and len(candidate) < 40 and not re.search(r'\d', candidate):
                # Prioritize candidates with common surnames
                if any(surname in candidate.lower() for surname in common_surnames):
                    return candidate
                # Otherwise still accept if it looks like a proper name
                if not re.search(r'Government|Ministry|Department|Card|Number|India|Address', candidate, re.IGNORECASE):
                    return candidate

    # Fifth priority: Look for lines with 2-3 words that could be names
    for line in lines:
        line = line.strip()
        words = line.split()

        # Skip obvious non-name lines
        if any(word.lower() in line.lower() for word in non_name_indicators) or re.search(r'\d', line):
            continue

        # Line with 2-3 words of reasonable length could be a name
        if (2 <= len(words) <= 3 and
            all(2 < len(word) < 15 for word in words) and
            5 < len(line) < 40):
            return line

    return None


def extract_dob(text):
    """Extract Date of Birth from Aadhaar text with improved patterns"""
    # Expanded patterns for DOB
    dob_patterns = [
        r'(?:DOB|Date of Birth|जन्म तिथि)\s?:\s?(\d{2}[/-]\d{2}[/-]\d{4})',
        r'(?:DOB|Date of Birth|जन्म तिथि)\s?(\d{2}[/-]\d{2}[/-]\d{4})',
        r'(?:Year of Birth|जन्म का वर्ष)\s?:\s?(\d{4})',
        r'\b(\d{2}[/-]\d{2}[/-]\d{4})\b',  # Find any date format
        r'(?:Born|DOB)[\s:]+(\d{2}[/-]\d{2}[/-]\d{4})',
    ]

    # Fix look-behind pattern by using a different approach
    # Search for DOB followed by year
    for pattern in dob_patterns:
        matches = re.search(pattern, text, re.IGNORECASE | re.MULTILINE)
        if matches:
            return matches.group(1).strip()

    # Special case for DOB followed by year
    dob_year_match = re.search(r'DOB[\s:]+(\d{4})', text, re.IGNORECASE)
    if dob_year_match:
        return dob_year_match.group(1).strip()

    return None

def extract_address(text):
    """Extract address from Aadhaar text with improved detection"""
    # Expanded patterns for address - fixed to avoid look-behind issues
    address_patterns = [
        r'(?:Address|पता)\s?:?\s?(.*?)(?:\n\s*\d{12}|$|Aadhaar|UID|VID)',
        r'(?:Address|पता)\s?:?\s?(.*?)(?:\n\s*\d{6}|$)',  # Address until PIN code
    ]

    for pattern in address_patterns:
        matches = re.search(pattern, text, re.IGNORECASE | re.DOTALL)
        if matches:
            address = matches.group(1).strip()
            # Clean up the address
            address = re.sub(r'\n+', ' ', address)
            address = re.sub(r'\s+', ' ', address)

            # Validate: real addresses are typically 10+ characters
            if len(address) > 10:
                return address

    # Fix the look-behind patterns by using a different approach
    # Look for Pin Code followed by address
    pin_match = re.search(r'Pin Code[\s:]+(\d{6})[\s\n]+(.*?)(?=\n\n|\n\d{12}|\n?$)', text, re.DOTALL | re.IGNORECASE)
    if pin_match:
        address = pin_match.group(2).strip()
        address = re.sub(r'\n+', ' ', address)
        address = re.sub(r'\s+', ' ', address)
        if len(address) > 10:
            return address

    # Look for DOB followed by address
    lines = text.split('\n')
    for i, line in enumerate(lines):
        if re.search(r'DOB|Date of Birth', line, re.IGNORECASE):
            # Look for Address keyword in subsequent lines
            for j in range(i+1, min(i+5, len(lines))):
                if re.search(r'Address|पता', lines[j], re.IGNORECASE):
                    if j+1 < len(lines):
                        address_text = lines[j+1].strip()
                        if len(address_text) > 10 and not re.search(r'\d{12}', address_text):
                            return address_text

    # Try to find address between name/DOB and Aadhaar number
    aadhaar_match = re.search(r'\d{4}\s?\d{4}\s?\d{4}', text)
    dob_match = re.search(r'DOB|Date of Birth', text, re.IGNORECASE)

    if aadhaar_match and dob_match:
        start_pos = dob_match.end()
        end_pos = aadhaar_match.start()

        if end_pos > start_pos:
            address_text = text[start_pos:end_pos].strip()
            # Clean up and validate
            address_text = re.sub(r'\n+', ' ', address_text)
            address_text = re.sub(r'\s+', ' ', address_text)

            if len(address_text) > 10 and not re.search(r'(Male|Female|Transgender)', address_text, re.IGNORECASE):
                return address_text

    return None


def extract_dob(text):
    """Extract Date of Birth from Aadhaar text with improved patterns"""
    # Expanded patterns for DOB
    dob_patterns = [
        r'(?:DOB|Date of Birth|जन्म तिथि)\s?:\s?(\d{2}[/-]\d{2}[/-]\d{4})',
        r'(?:DOB|Date of Birth|जन्म तिथि)\s?(\d{2}[/-]\d{2}[/-]\d{4})',
        r'(?:Year of Birth|जन्म का वर्ष)\s?:\s?(\d{4})',
        r'\b(\d{2}[/-]\d{2}[/-]\d{4})\b',  # Find any date format
        r'(?:Born|DOB)[\s:]+(\d{2}[/-]\d{2}[/-]\d{4})',
        r'(?<=DOB)[\s:]+(\d{4})',  # Year only
    ]

    for pattern in dob_patterns:
        matches = re.search(pattern, text, re.IGNORECASE | re.MULTILINE)
        if matches:
            return matches.group(1).strip()

    return None



def extract_gender(text):
    """Extract gender from Aadhaar text with improved detection"""
    # Look for common gender indicators with surrounding context
    if re.search(r'\b(MALE|M[/:]|पुरुष)\b', text, re.IGNORECASE):
        return "Male"
    elif re.search(r'\b(FEMALE|F[/:]|महिला)\b', text, re.IGNORECASE):
        return "Female"
    elif re.search(r'\b(TRANSGENDER|T[/:]|ट्रांसजेंडर)\b', text, re.IGNORECASE):
        return "Transgender"

    # Look for gender near DOB or other common patterns
    context_window = 100
    dob_match = re.search(r'DOB|Date of Birth', text, re.IGNORECASE)
    if dob_match:
        pos = dob_match.end()
        nearby_text = text[pos:pos+context_window]

        if re.search(r'\bM\b|\bMALE\b', nearby_text, re.IGNORECASE):
            return "Male"
        elif re.search(r'\bF\b|\bFEMALE\b', nearby_text, re.IGNORECASE):
            return "Female"

    return None

def extract_address(text):
    """Extract address from Aadhaar text with improved detection"""
    # Expanded patterns for address
    address_patterns = [
        r'(?:Address|पता)\s?:?\s?(.*?)(?:\n\s*\d{12}|$|Aadhaar|UID|VID)',
        r'(?:Address|पता)\s?:?\s?(.*?)(?:\n\s*\d{6}|$)',  # Address until PIN code
        r'(?<=Pin Code)[\s:]+\d{6}[\s\n]+(.*?)(?=\n\n|\n\d{12}|\n?$)',  # After PIN code in some formats
        r'(?<=DOB)[\s\S]*?(?:Address|पता)\s?:?\s?(.*?)(?:\n\s*\d{12}|$|To|UID|VID)',  # After DOB
    ]

    for pattern in address_patterns:
        matches = re.search(pattern, text, re.IGNORECASE | re.DOTALL)
        if matches:
            address = matches.group(1).strip()
            # Clean up the address
            address = re.sub(r'\n+', ' ', address)
            address = re.sub(r'\s+', ' ', address)

            # Validate: real addresses are typically 10+ characters
            if len(address) > 10:
                return address

    # Try to find address between name/DOB and Aadhaar number
    aadhaar_match = re.search(r'\d{4}\s?\d{4}\s?\d{4}', text)
    dob_match = re.search(r'DOB|Date of Birth', text, re.IGNORECASE)

    if aadhaar_match and dob_match:
        start_pos = dob_match.end()
        end_pos = aadhaar_match.start()

        if end_pos > start_pos:
            address_text = text[start_pos:end_pos].strip()
            # Clean up and validate
            address_text = re.sub(r'\n+', ' ', address_text)
            address_text = re.sub(r'\s+', ' ', address_text)

            if len(address_text) > 10 and not re.search(r'(Male|Female|Transgender)', address_text, re.IGNORECASE):
                return address_text

    return None

def extract_pin_code(text):
    """Extract PIN code from address with improved detection"""
    # Indian PIN code is 6 digits, check in various contexts
    pin_patterns = [
        r'(?:PIN|Pin Code|पिन)[:\s-]*(\d{6})',
        r'(?<=\s)(\d{6})(?=\s|$|,|\.|\/)',  # Standalone PIN
        r'(?<=\D)(\d{6})(?=\D|$)',  # PIN not adjacent to other numbers
    ]

    for pattern in pin_patterns:
        matches = re.search(pattern, text)
        if matches:
            return matches.group(1)

    # As fallback, find any 6-digit number that could be a PIN code
    all_pins = re.findall(r'\b\d{6}\b', text)
    if all_pins:
        # Return the first occurrence, assuming it's the PIN code
        return all_pins[0]

    return None

def process_aadhaar_card(image_path):
    """Process the Aadhaar card image and extract information using multiple techniques"""
    # Preprocess the image with multiple techniques
    processed_image_paths = preprocess_image(image_path)

    all_extracted_text = []

    # Try different OCR configurations on each processed image
    for img_path in processed_image_paths:
        try:
            # Try different page segmentation modes for better results
            for psm in [3, 4, 6]:  # 3=auto, 4=single column, 6=single block
                config = f'--psm {psm} --oem 3'
                text = pytesseract.image_to_string(Image.open(img_path), lang='eng', config=config)
                all_extracted_text.append(text)
        except Exception as e:
            print(f"OCR Error on {img_path}: {e}")
        finally:
            # Clean up processed image
            try:
                os.remove(img_path)
            except:
                pass

    # Combine all extracted text for better pattern matching
    combined_text = "\n".join(all_extracted_text)

    # Extract information using improved patterns
    aadhaar_number = extract_aadhaar_number(combined_text)
    name = extract_name(combined_text)
    dob = extract_dob(combined_text)
    gender = extract_gender(combined_text)
    address = extract_address(combined_text)
    pin_code = extract_pin_code(combined_text)

    # Return the extracted information and raw text for debugging
    return {
        "aadhaar_number": aadhaar_number,
        "name": name,
        "dob": dob,
        "gender": gender,
        "address": address,
        "pin_code": pin_code,
        "raw_text": combined_text  # For debugging
    }

@app.route('/')
def index():
    """Render the main page"""
    return '''
    <!DOCTYPE html>
    <html>
    <head>
        <title>Aadhaar Card OCR</title>
        <style>
            body {
                font-family: Arial, sans-serif;
                max-width: 800px;
                margin: 0 auto;
                padding: 20px;
            }
            .container {
                border: 1px solid #ddd;
                padding: 20px;
                border-radius: 5px;
            }
            .result-container {
                margin-top: 20px;
                padding: 15px;
                border: 1px solid #ddd;
                border-radius: 5px;
                display: none;
            }
            .form-group {
                margin-bottom: 15px;
            }
            #preview {
                max-width: 300px;
                max-height: 200px;
                margin-top: 10px;
                display: none;
            }
            table {
                width: 100%;
                border-collapse: collapse;
            }
            th, td {
                padding: 8px;
                text-align: left;
                border-bottom: 1px solid #ddd;
            }
            .raw-text {
                font-size: 10px;
                max-height: 150px;
                overflow-y: auto;
                background-color: #f5f5f5;
                padding: 8px;
                border-radius: 4px;
                white-space: pre-wrap;
            }
            .progress {
                height: 20px;
                background-color: #f0f0f0;
                border-radius: 4px;
                margin-top: 15px;
                position: relative;
                overflow: hidden;
                display: none;
            }
            .progress-bar {
                height: 100%;
                background-color: #4CAF50;
                width: 0%;
                transition: width 0.3s;
                text-align: center;
                color: white;
                line-height: 20px;
            }
        </style>
    </head>
    <body>
        <div class="container">
            <h1>Aadhaar Card OCR System</h1>
            <p>Upload an image of an Aadhaar card to extract information.</p>

            <form id="uploadForm" enctype="multipart/form-data">
                <div class="form-group">
                    <label for="aadhaarImage">Upload Aadhaar Card Image:</label><br>
                    <input type="file" id="aadhaarImage" name="file" accept=".jpg, .jpeg, .png" required>
                </div>

                <img id="preview" alt="Image preview">

                <div class="progress" id="progress">
                    <div class="progress-bar" id="progress-bar">0%</div>
                </div>

                <div class="form-group">
                    <button type="submit">Extract Information</button>
                </div>
            </form>

            <div id="result" class="result-container">
                <h2>Extracted Information</h2>
                <table>
                    <tr>
                        <th>Field</th>
                        <th>Value</th>
                    </tr>
                    <tr>
                        <td>Name</td>
                        <td id="name"></td>
                    </tr>
                    <tr>
                        <td>Aadhaar Number</td>
                        <td id="aadhaar_number"></td>
                    </tr>
                    <tr>
                        <td>Date of Birth</td>
                        <td id="dob"></td>
                    </tr>
                    <tr>
                        <td>Gender</td>
                        <td id="gender"></td>
                    </tr>
                    <tr>
                        <td>Address</td>
                        <td id="address"></td>
                    </tr>
                    <tr>
                        <td>PIN Code</td>
                        <td id="pin_code"></td>
                    </tr>
                    <tr>
                        <td>Raw OCR Text</td>
                        <td><div id="raw_text" class="raw-text"></div></td>
                    </tr>
                </table>
            </div>

            <div id="loading" style="display:none;">
                <p>Processing image, please wait... This might take up to 30 seconds depending on the image quality.</p>
            </div>

            <div id="error" style="display:none; color: red; margin-top: 15px; padding: 10px; border: 1px solid #ffcccc; background-color: #ffeeee; border-radius: 4px;">
            </div>
        </div>

        <script>
            // Show image preview
            document.getElementById('aadhaarImage').addEventListener('change', function(event) {
                const file = event.target.files[0];
                const preview = document.getElementById('preview');

                if (file) {
                    const reader = new FileReader();

                    reader.onload = function() {
                        preview.src = reader.result;
                        preview.style.display = 'block';
                    }

                    reader.readAsDataURL(file);
                }
            });

            // Simulated progress bar
            function simulateProgress() {
                const progressBar = document.getElementById('progress-bar');
                const progress = document.getElementById('progress');
                let width = 0;
                progress.style.display = 'block';

                const interval = setInterval(() => {
                    if (width >= 90) {
                        clearInterval(interval);
                    } else {
                        width += Math.random() * 10;
                        if (width > 90) width = 90;
                        progressBar.style.width = width + '%';
                        progressBar.textContent = Math.round(width) + '%';
                    }
                }, 500);

                return {
                    complete: function() {
                        progressBar.style.width = '100%';
                        progressBar.textContent = '100%';
                        setTimeout(() => {
                            progress.style.display = 'none';
                        }, 500);
                    }
                };
            }

            // Form submission
            document.getElementById('uploadForm').addEventListener('submit', function(e) {
                e.preventDefault();

                const fileInput = document.getElementById('aadhaarImage');
                const file = fileInput.files[0];

                if (!file) {
                    showError('Please select a file');
                    return;
                }

                // Hide previous results and show loading
                document.getElementById('result').style.display = 'none';
                document.getElementById('error').style.display = 'none';
                document.getElementById('loading').style.display = 'block';

                const progress = simulateProgress();

                const formData = new FormData();
                formData.append('file', file);

                fetch('/process', {
                    method: 'POST',
                    body: formData
                })
                .then(response => response.json())
                .then(data => {
                    document.getElementById('loading').style.display = 'none';
                    progress.complete();

                    if (data.error) {
                        showError(data.error);
                        return;
                    }

                    // Display results
                    document.getElementById('name').textContent = data.name || 'Not found';
                    document.getElementById('aadhaar_number').textContent = data.aadhaar_number || 'Not found';
                    document.getElementById('dob').textContent = data.dob || 'Not found';
                    document.getElementById('gender').textContent = data.gender || 'Not found';
                    document.getElementById('address').textContent = data.address || 'Not found';
                    document.getElementById('pin_code').textContent = data.pin_code || 'Not found';
                    document.getElementById('raw_text').textContent = data.raw_text || 'No text extracted';

                    document.getElementById('result').style.display = 'block';
                })
                .catch(error => {
                    document.getElementById('loading').style.display = 'none';
                    progress.complete();
                    showError('An error occurred: ' + error.message);
                });
            });

            function showError(message) {
                const errorDiv = document.getElementById('error');
                errorDiv.textContent = message;
                errorDiv.style.display = 'block';
            }
        </script>
    </body>
    </html>
    '''

@app.route('/process', methods=['POST'])
def process():
    """Process the uploaded image"""
    if 'file' not in request.files:
        return jsonify({"error": "No file part"}), 400

    file = request.files['file']

    if file.filename == '':
        return jsonify({"error": "No selected file"}), 400

    if file and allowed_file(file.filename):
        try:
            # Create a unique filename
            filename = secure_filename(file.filename)
            filename = f"{uuid.uuid4()}_{filename}"
            filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)

            # Save the uploaded file
            file.save(filepath)

            # Process the image
            result = process_aadhaar_card(filepath)

            # Clean up - remove the uploaded file
            try:
                os.remove(filepath)
            except:
                pass

            return jsonify(result)

        except Exception as e:
            return jsonify({"error": f"Processing error: {str(e)}"}), 500

    return jsonify({"error": "Invalid file format. Please upload a JPG, JPEG or PNG file"}), 400

if __name__ == '__main__':
    # Check if tesseract is installed
    try:
        pytesseract.get_tesseract_version()
        print("Tesseract is installed. Version:", pytesseract.get_tesseract_version())
    except:
        print("ERROR: Tesseract is not installed or not in PATH.")
        print("Please install Tesseract OCR: https://github.com/tesseract-ocr/tesseract")
        exit(1)

    # Run the Flask application
    app.run(debug=True)