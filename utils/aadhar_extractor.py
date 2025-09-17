import sys
import json
import base64
import os
import tempfile
import re
import cv2
import numpy as np
from PIL import Image
import pytesseract
import math

def extract_patient_data_from_base64(base64_image):
    """
    Extract patient information from a base64 encoded Aadhar card image.
    """
    try:
        # Remove data URI prefix if present
        if "base64," in base64_image:
            base64_image = base64_image.split("base64,")[1]
        
        # Create a temporary directory for processing
        with tempfile.TemporaryDirectory() as temp_dir:
            # Save the base64 image to a temporary file
            temp_image_path = os.path.join(temp_dir, "aadhar_image.jpg")
            with open(temp_image_path, "wb") as f:
                f.write(base64.b64decode(base64_image))
            
            # Correct image orientation if needed
            corrected_image_path = correct_image_orientation(temp_image_path, temp_dir)
            
            # Process the image with multiple approaches
            raw_text = preprocess_and_extract_text(corrected_image_path)
            
            # Print raw text for debugging - using stderr so it doesn't interfere with JSON output
            print("Raw extracted text:", file=sys.stderr)
            print(raw_text[:500] + "..." if len(raw_text) > 500 else raw_text, file=sys.stderr)
            
            # Extract information
            name = extract_name(raw_text)
            age = extract_age_from_dob(raw_text)
            gender = extract_gender(raw_text)
            aadhaar_number = extract_aadhaar_number(raw_text)
            
            # Determine success status
            success = bool(name or age or gender)
            
            # Return the extracted information
            return {
                "success": success,
                "aadhaar_number": aadhaar_number,
                "name": name,
                "age": age,
                "gender": gender,
                "raw_text": raw_text,
                "message": "Successfully extracted data" if success else "No patient data could be extracted"
            }
    
    except Exception as e:
        print(f"Extraction error: {str(e)}", file=sys.stderr)
        return {
            "success": False,
            "error": str(e),
            "message": "An error occurred during patient data extraction"
        }

def correct_image_orientation(image_path, temp_dir):
    """Detect and correct image orientation"""
    try:
        # Read the image
        img = cv2.imread(image_path)
        
        # Try to detect if image needs rotation
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        
        # OCR on original orientation
        original_text = pytesseract.image_to_string(gray, config='--psm 11')
        
        # Check for common Aadhar keywords
        keywords = ['government', 'india', 'aadhaar', 'unique', 'identification', 'आधार', 'भारत']
        original_score = sum(1 for keyword in keywords if keyword.lower() in original_text.lower())
        
        best_rotation = 0
        best_score = original_score
        
        # Try different orientations
        for angle in [90, 180, 270]:
            # Rotate image
            height, width = img.shape[:2]
            center = (width // 2, height // 2)
            rotation_matrix = cv2.getRotationMatrix2D(center, angle, 1.0)
            rotated = cv2.warpAffine(img, rotation_matrix, (width, height))
            
            # OCR on rotated image
            rotated_gray = cv2.cvtColor(rotated, cv2.COLOR_BGR2GRAY)
            rotated_text = pytesseract.image_to_string(rotated_gray, config='--psm 11')
            
            # Count keywords
            score = sum(1 for keyword in keywords if keyword.lower() in rotated_text.lower())
            
            # Update best rotation if this one is better
            if score > best_score:
                best_score = score
                best_rotation = angle
        
        # Apply best rotation if needed
        if best_rotation != 0:
            print(f"Rotating image by {best_rotation} degrees", file=sys.stderr)
            height, width = img.shape[:2]
            center = (width // 2, height // 2)
            rotation_matrix = cv2.getRotationMatrix2D(center, best_rotation, 1.0)
            rotated_img = cv2.warpAffine(img, rotation_matrix, (width, height))
            
            # Save rotated image
            rotated_path = os.path.join(temp_dir, "rotated_aadhar.jpg")
            cv2.imwrite(rotated_path, rotated_img)
            return rotated_path
        
        return image_path  # Return original if no rotation needed
        
    except Exception as e:
        print(f"Orientation correction error: {str(e)}", file=sys.stderr)
        return image_path  # Return original image path on error

def preprocess_and_extract_text(image_path):
    """Process the image with multiple techniques and combine OCR results"""
    # Read image using OpenCV
    image = cv2.imread(image_path)
    
    # Apply multiple preprocessing methods to maximize text extraction
    all_text = []
    
    # Method 1: Basic grayscale
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    text = pytesseract.image_to_string(gray, lang='eng')
    all_text.append(text)
    
    # Method 2: Otsu's thresholding
    _, binary = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    text = pytesseract.image_to_string(binary, lang='eng')
    all_text.append(text)
    
    # Method 3: Adaptive thresholding
    adaptive = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 11, 2)
    text = pytesseract.image_to_string(adaptive, lang='eng')
    all_text.append(text)
    
    # Method 4: Noise reduction
    denoised = cv2.fastNlMeansDenoising(gray, None, 10, 7, 21)
    text = pytesseract.image_to_string(denoised, lang='eng')
    all_text.append(text)
    
    # Method 5: Bilateral filtering (preserves edges)
    bilateral = cv2.bilateralFilter(gray, 9, 75, 75)
    text = pytesseract.image_to_string(bilateral, lang='eng')
    all_text.append(text)
    
    # Method 6: Enhanced contrast
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    enhanced = clahe.apply(gray)
    text = pytesseract.image_to_string(enhanced, lang='eng')
    all_text.append(text)
    
    # Try different page segmentation modes
    for psm in [3, 4, 6, 11]:  # 3=auto, 4=single column, 6=single block, 11=sparse text
        text = pytesseract.image_to_string(gray, lang='eng', config=f'--psm {psm}')
        all_text.append(text)
    
    # Combine all text results
    combined_text = "\n".join(all_text)
    
    return combined_text

def extract_name(text):
    """
    Extract name from the Aadhar card text with improved filtering for false positives
    """
    # Clean the text and split into lines for analysis
    lines = [line.strip() for line in text.split('\n') if line.strip()]
    
    # List of common terms that are not names
    non_name_indicators = [
        'government', 'india', 'aadhaar', 'unique', 'identification', 'authority',
        'issue', 'date', 'dob', 'birth', 'year', 'address', 'male', 'female',
        'gender', 'father', 'wife', 'husband', 'enrollment', 'number', 'आधार',
        'भारत', 'अधिकार', 'सरकार', 'to:', 'signature', 'address:', 'verified', 'uidai',
        'valid', 'card', 'vip', 'toll', 'free', 'help', 'line', 'registered',
        'mobile', 'email', 'care', 'corporation', 'department'
    ]
    
    # Common Indian surnames to increase confidence in name detection
    common_surnames = [
        'singh', 'kumar', 'sharma', 'patel', 'gupta', 'jain', 'shah', 'verma',
        'mishra', 'yadav', 'pandey', 'agarwal', 'reddy', 'nair', 'pillai', 'iyer',
        'rao', 'mukherjee', 'chatterjee', 'banerjee', 'das', 'bose', 'dutta',
        'roy', 'sinha', 'choudhury', 'dey', 'menon', 'rajan', 'cherian', 'thomas',
        'george', 'khanna', 'kapoor', 'chopra', 'bajaj', 'bhatia'
    ]
    
    # First attempt: Look for properly formatted name lines
    # A name usually appears as a standalone line with 2-3 words
    for line in lines:
        # Skip lines with numbers or if too short
        if re.search(r'\d', line) or len(line) < 5 or len(line) > 40:
            continue
        
        # Skip if line contains non-name indicators
        if any(word.lower() in line.lower() for word in non_name_indicators):
            continue
        
        # Check for typical name format (2-3 words, properly capitalized)
        words = line.split()
        if 2 <= len(words) <= 3 and all(word[0].isupper() for word in words if len(word) > 1):
            # Check if contains any common Indian surname for higher confidence
            if any(surname in line.lower() for surname in common_surnames):
                return line
            
            # Still accept if it looks like a proper name
            return line
    
    # Second attempt: Look for name near "Government of India" header
    for i, line in enumerate(lines):
        if re.search(r'government.+india|government.+of.+india', line.lower()):
            # Names often appear 1-3 lines after "Government of India"
            for offset in range(1, 4):
                if i + offset < len(lines):
                    candidate = lines[i + offset].strip()
                    
                    # Skip if contains non-name indicators or is too short
                    if any(word.lower() in candidate.lower() for word in non_name_indicators) or len(candidate) < 5:
                        continue
                    
                    # Check if it looks like a name (2-3 words without numbers)
                    words = candidate.split()
                    if 1 <= len(words) <= 3 and not re.search(r'\d', candidate):
                        return candidate
    
    # Third attempt: Look for patterns like "Name: ..." or "To: ..."
    name_patterns = [
        r'(?i)Name\s*:\s*([A-Za-z\s]+)',
        r'(?i)To\s*:\s*([A-Za-z\s]+)',
        r'(?i)नाम\s*:\s*([A-Za-z\s]+)'
    ]
    
    for pattern in name_patterns:
        matches = re.search(pattern, text)
        if matches:
            candidate = matches.group(1).strip()
            
            # Skip if contains non-name indicators
            if any(word.lower() in candidate.lower() for word in non_name_indicators):
                continue
                
            # Basic validation
            if len(candidate) > 5 and ' ' in candidate and not re.search(r'\d', candidate):
                return candidate
    
    return None

def extract_age_from_dob(text):
    """Extract age from DOB in Aadhar card with improved patterns"""
    # First try to find DOB in various formats
    dob_patterns = [
        r'(?i)DOB\s*:\s*(\d{2}[/-]\d{2}[/-]\d{4})',
        r'(?i)Date of Birth\s*:\s*(\d{2}[/-]\d{2}[/-]\d{4})',
        r'(?i)Year of Birth\s*:\s*(\d{4})',
        r'(?i)DOB\s*(\d{2}[/-]\d{2}[/-]\d{4})',
        r'(?i)Birth\s*:\s*(\d{2}[/-]\d{2}[/-]\d{4})',
        r'(?i)जन्म\s*तिथि\s*:\s*(\d{2}[/-]\d{2}[/-]\d{4})',
        r'\b(\d{2}[/-]\d{2}[/-]\d{4})\b'  # General date pattern
    ]
    
    for pattern in dob_patterns:
        matches = re.search(pattern, text)
        if matches:
            dob = matches.group(1)
            
            # If it's just a year
            if re.match(r'^\d{4}$', dob):
                import datetime
                current_year = datetime.datetime.now().year
                age = current_year - int(dob)
                return age
            
            # If it's a full date (DD/MM/YYYY or similar)
            try:
                import datetime
                
                # Try different date formats
                for fmt in ['%d/%m/%Y', '%d-%m-%Y', '%Y/%m/%d', '%Y-%m-%d']:
                    try:
                        date_obj = datetime.datetime.strptime(dob, fmt)
                        current_date = datetime.datetime.now()
                        age = current_date.year - date_obj.year
                        # Adjust age if birthday hasn't occurred yet this year
                        if (current_date.month, current_date.day) < (date_obj.month, date_obj.day):
                            age -= 1
                        return age
                    except ValueError:
                        continue
            except Exception:
                pass
    
    # If direct extraction failed, look for age
    age_patterns = [
        r'(?i)Age\s*:\s*(\d+)',
        r'(?i)Age\s*(\d+)',
        r'\bAge (\d+)\b',
        r'(?i)आयु\s*:\s*(\d+)'
    ]
    
    for pattern in age_patterns:
        matches = re.search(pattern, text)
        if matches:
            try:
                age = int(matches.group(1))
                # Sanity check - ages on Aadhar are typically between 0-120
                if 0 < age < 120:
                    return age
            except ValueError:
                pass
    
    return None

def extract_aadhaar_number(text):
    """Extract the 12-digit Aadhaar number using improved regex"""
    # Try to find the 12-digit number in standard formats
    patterns = [
        r'\b(\d{4}\s\d{4}\s\d{4})\b',  # Format: 1234 5678 9012
        r'\b(\d{4}-\d{4}-\d{4})\b',     # Format: 1234-5678-9012
        r'\b(\d{12})\b'                 # Format: 123456789012 (without spaces)
    ]
    
    for pattern in patterns:
        matches = re.findall(pattern, text)
        if matches:
            # Clean the number by removing spaces and dashes
            aadhaar_number = re.sub(r'[\s-]', '', matches[0])
            
            # Validate it's a 12-digit number
            if len(aadhaar_number) == 12 and aadhaar_number.isdigit():
                return aadhaar_number
    
    # Fallback: look for any sequence of 12 digits that might be an Aadhaar number
    # This helps with OCR errors where spaces might be misrecognized
    clean_text = re.sub(r'[^0-9]', ' ', text)  # Replace non-digits with spaces
    chunks = clean_text.split()
    
    for chunk in chunks:
        if len(chunk) == 12 and chunk.isdigit():
            return chunk
    
    # Try to find segments that could be an Aadhaar number with errors
    for i, chunk in enumerate(chunks):
        # If we find a 4-digit segment, check if next segments form a complete number
        if len(chunk) == 4 and chunk.isdigit():
            if i+2 < len(chunks) and len(chunks[i+1]) == 4 and len(chunks[i+2]) == 4:
                if chunks[i+1].isdigit() and chunks[i+2].isdigit():
                    return chunk + chunks[i+1] + chunks[i+2]
    
    return None

def extract_gender(text):
    """Extract gender from Aadhaar text with improved detection"""
    # Look directly for gender indicators
    male_patterns = [
        r'\bMALE\b', r'\bMale\b', r'\bmale\b',
        r'GENDER\s*:\s*M\b', r'SEX\s*:\s*M\b',
        r'Gender\s*:\s*Male', r'पुरुष'
    ]
    
    female_patterns = [
        r'\bFEMALE\b', r'\bFemale\b', r'\bfemale\b',
        r'GENDER\s*:\s*F\b', r'SEX\s*:\s*F\b',
        r'Gender\s*:\s*Female', r'महिला'
    ]
    
    for pattern in male_patterns:
        if re.search(pattern, text):
            return "Male"
    
    for pattern in female_patterns:
        if re.search(pattern, text):
            return "Female"
    
    # Check for gender near known contexts like DOB
    dob_match = re.search(r'DOB|Date of Birth', text, re.IGNORECASE)
    if dob_match:
        # Look for gender indicators in the vicinity of DOB
        context = text[max(0, dob_match.start() - 50):min(len(text), dob_match.end() + 100)]
        
        if re.search(r'\bM\b|\bMALE\b|\bMale\b', context, re.IGNORECASE):
            return "Male"
        if re.search(r'\bF\b|\bFEMALE\b|\bFemale\b', context, re.IGNORECASE):
            return "Female"
    
    return None

if __name__ == "__main__":
    try:
        # Read base64 image data from stdin
        base64_image = sys.stdin.read().strip()
        
        # Process the image
        result = extract_patient_data_from_base64(base64_image)
        
        # Output ONLY the JSON result to stdout so it can be properly parsed
        print(json.dumps(result))
    except Exception as e:
        # Send error as valid JSON to stdout
        error_result = {
            "success": False,
            "error": str(e),
            "message": "Failed to process Aadhar image"
        }
        print(json.dumps(error_result))
