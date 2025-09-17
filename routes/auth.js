// file: routes/auth.js

import express from 'express';
import User from '../models/User.js'; // This now imports the Sequelize User model
import auth from '../middleware/auth.js'; // Assuming this middleware exists and works
import { Op } from 'sequelize';

const router = express.Router();

// Register route
router.post('/register', async (req, res) => {
  try {
    const { username, email, password, role } = req.body;
    // We now call the static method which contains all the logic
    const result = await User.register({ username, email, password, role });
    res.status(201).json({ success: true, ...result });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(400).json({ success: false, error: error.message });
  }
});

// Login route
router.post('/login', async (req, res) => {
  try {
    const { email, username, password } = req.body;
    // Call the static login method
    const result = await User.login({ email, username, password });
    res.status(200).json({ success: true, ...result });
  } catch (error) {
    console.error('Login error:', error);
    res.status(401).json({ success: false, error: error.message });
  }
});

// Get user profile
router.get('/user/profile', auth, async (req, res) => {
  try {
    // The auth middleware should give us the user_id (the UUID)
    const profile = await User.getProfile(req.user.userId);
    res.status(200).json({ success: true, ...profile });
  } catch (error) {
    console.error('Profile fetch error:', error);
    res.status(404).json({ success: false, error: error.message });
  }
});

// Update user profile
router.put('/user/profile', auth, async (req, res) => {
  try {
    const { username } = req.body;

    // Find the user first
    const user = await User.findOne({ where: { user_id: req.user.userId } });
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    // Check if username is being changed and if it's already taken
    if (username && username !== user.username) {
      const existingUsername = await User.findOne({ where: { username } });
      if (existingUsername) {
        return res.status(400).json({ success: false, error: 'Username already taken' });
      }
      user.username = username;
      await user.save(); // Save the changes
    }
    
    // Return the updated user info
    const updatedProfile = {
      userId: user.user_id,
      username: user.username,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
      last_login: user.last_login,
    };

    res.status(200).json({ success: true, ...updatedProfile });
  } catch (error) {
    console.error('Profile update error:', error);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

export default router;