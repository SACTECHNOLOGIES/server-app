def is_image_bright_lab(image, brightness_threshold=70):
    lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
    L_channel = lab[:, :, 0]  # Lightness channel (0-255)
    mean_L = np.mean(L_channel)
    return mean_L > brightness_threshold, mean_L

def is_image_bright_hsv(image, brightness_threshold=130):
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    V_channel = hsv[:, :, 2]
    mean_V = np.mean(V_channel)
    return mean_V > brightness_threshold, mean_V
