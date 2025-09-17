// file: models/Patient.js

import { DataTypes, Op } from 'sequelize';
import sequelize from '../config/database.js'; // Import the connection
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

const Patient = sequelize.define('Patient', {
  patient_id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    allowNull: false,
    unique: true,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  phone: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
  },
  age: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  gender: {
    type: DataTypes.ENUM('Male', 'Female', 'Other'),
    allowNull: false,
  },
  pregnancy_status: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
  // The 'medical_history' relation will be defined separately after all models are created.
}, {
  timestamps: true, // Use Sequelize's automatic createdAt and updatedAt
  indexes: [
    { fields: ['name'] },
    { fields: ['createdAt'] },
  ]
});

// --- Static Methods attached directly to the Model ---

Patient.createPatient = async function({ name, phone, age, gender, pregnancy_status }) {
  const patient = await this.create({
    name,
    phone,
    age,
    gender,
    pregnancy_status: pregnancy_status || false,
  });
  // Return a plain object, similar to the original function
  return patient.toJSON();
};

Patient.updatePatient = async function(patientId, { name, phone, age, gender, pregnancy_status }) {
  const patient = await this.findOne({ where: { patient_id: patientId } });
  if (!patient) {
    throw new Error("Patient not found");
  }

  if (phone && phone.trim() !== '') {
    const existingPatientWithPhone = await this.findOne({
      where: {
        phone,
        patient_id: { [Op.ne]: patientId } // 'ne' means Not Equal
      }
    });
    if (existingPatientWithPhone) {
      throw new Error("Phone number is already registered with another patient");
    }
  }
  
  // Directly update the instance and save
  patient.name = name;
  patient.phone = phone || '';
  patient.age = age;
  patient.gender = gender;
  patient.pregnancy_status = gender === "Female" ? pregnancy_status : false;
  
  await patient.save();
  return patient.toJSON();
};

Patient.fetchPatients = async function(page, limit, searchQuery) {
  const offset = (page - 1) * limit;
  // Use findAndCountAll for efficient pagination
  const { count, rows } = await this.findAndCountAll({
    where: {
      [Op.or]: [
        { name: { [Op.iLike]: `%${searchQuery}%` } }, // iLike is case-insensitive
        { phone: { [Op.iLike]: `%${searchQuery}%` } },
      ],
    },
    order: [['createdAt', 'DESC']],
    offset: offset,
    limit: limit,
  });

  return {
    patients: rows,
    totalPatients: count,
    totalPages: Math.ceil(count / limit),
  };
};

export default Patient;