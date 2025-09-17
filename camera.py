# camera_recorder.py
import cv2
import socketio
import base64
import time

sio = socketio.Client()
recording = False
video_writer = None
fourcc = cv2.VideoWriter_fourcc(*'mp4v')

@sio.event
def connect():
    print("Connected to Node.js server")
    sio.emit("python_ready")

@sio.event
def start_recording():
    global recording, video_writer
    recording = True
    timestamp = int(time.time())
    video_path = f"recording_{timestamp}.mp4"
    video_writer = cv2.VideoWriter(video_path, fourcc, 20.0, (640, 480))
    print(f"Recording started: {video_path}")

@sio.event
def stop_recording():
    global recording, video_writer
    recording = False
    if video_writer:
        video_writer.release()
        print("Recording stopped")
    sio.emit("recording_complete")

sio.connect("http://172.20.128.61:3000")

cap = cv2.VideoCapture(0)  # Default camera

try:
    while True:
        ret, frame = cap.read()
        if not ret:
            break

        # Send frame to React Native
        _, buffer = cv2.imencode(".jpg", frame)
        frame_base64 = base64.b64encode(buffer).decode("utf-8")
        sio.emit("video_frame", frame_base64)

        # Save frame if recording
        if recording and video_writer:
            video_writer.write(frame)

        cv2.waitKey(30)  # ~30 FPS

finally:
    cap.release()
    if video_writer:
        video_writer.release()
    sio.disconnect()