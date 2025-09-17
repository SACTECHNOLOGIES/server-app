// file: models/User.js

import { DataTypes, Op } from 'sequelize';
import sequelize from '../config/database.js'; // Import the connection
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

const User = sequelize.define('User', {
  user_id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    allowNull: false,
    unique: true,
  },
  username: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
  },
  email: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
    validate: {
      isEmail: true,
    },
  },
  password_hash: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  role: {
    type: DataTypes.ENUM('doctor', 'Manager', 'Staff'),
    allowNull: false,
    defaultValue: 'Staff',
  },
  last_login: {
    type: DataTypes.DATE,
    allowNull: true,
  },
}, {
  timestamps: true,
});


// --- Static Methods attached directly to the Model ---

User.register = async function({ username, email, password, role }) {
  const existingUser = await this.findOne({
    where: { [Op.or]: [{ email }, { username }] }
  });
  if (existingUser) {
    if (existingUser.email === email) throw new Error("A user with this email already exists");
    if (existingUser.username === username) throw new Error("Username already taken");
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  const user = await this.create({
    username,
    email,
    password_hash: hashedPassword,
    role: role || 'Staff',
  });

  const token = jwt.sign({ userId: user.user_id, role: user.role }, "JWT_SECRET", { expiresIn: "1d" });
  return { token, role: user.role };
};


User.login = async function({ username, email, password }) {
  let user;
  const whereClause = email ? { email } : { username };
  if (!email && !username) {
    throw new Error("Please provide either username or email");
  }
  user = await this.findOne({ where: whereClause });

  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw new Error("Invalid credentials");
  }

  // Update last_login and save
  user.last_login = new Date();
  await user.save();

  const token = jwt.sign(
    { userId: user.user_id, role: user.role, username: user.username, email: user.email },
    "JWT_SECRET",
    { expiresIn: "1d" }
  );
  
  // Return plain JSON object
  const userData = user.toJSON();
  return {
    token,
    role: userData.role,
    userId: userData.user_id,
    username: userData.username,
    email: userData.email,
  };
};

User.getProfile = async function(userId) {
  const user = await this.findOne({ where: { user_id: userId } });
  if (!user) {
    throw new Error("User not found");
  }
  // Return plain JSON to avoid sending back the Sequelize instance
  return {
    userId: user.user_id,
    username: user.username,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    last_login: user.last_login,
  };
};

export default User;