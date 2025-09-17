import cv2
import numpy as np

def is_image_bright(image, brightness_threshold=120):
    """Checks if an image is bright based on the mean brightness."""
    gray_image = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    mean_brightness = gray_image.mean()
    return mean_brightness > brightness_threshold, mean_brightness

def dim_image(image, factor=0.5):
    """Dims the image by multiplying pixel values by a factor (between 0 and 1)."""
    return np.clip(image * factor, 0, 255).astype(np.uint8)

# Load the bright image
image_path = './image.png'  # Change this to your image path
original_image = cv2.imread(image_path)

if original_image is None:
    raise ValueError("Error: Image could not be loaded. Check the file path.")

# Dim the image
dimmed_image = dim_image(original_image, factor=0.5)  # 50% brightness reduction

# Check brightness of both images
is_bright_original, mean_brightness_original = is_image_bright(original_image)
is_bright_dimmed, mean_brightness_dimmed = is_image_bright(dimmed_image)

# Display results
print(f"Original Image - Bright: {'Yes' if is_bright_original else 'No'}, Mean Brightness: {mean_brightness_original}")
print(f"Dimmed Image - Bright: {'Yes' if is_bright_dimmed else 'No'}, Mean Brightness: {mean_brightness_dimmed}")

# Save the dimmed image (optional)
cv2.imwrite("dimmed_image.jpg", dimmed_image)

# Show images (optional)
cv2.imshow("Original Image", original_image)
cv2.imshow("Dimmed Image", dimmed_image)
cv2.waitKey(0)
cv2.destroyAllWindows()
