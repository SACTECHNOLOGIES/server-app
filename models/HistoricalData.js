// file: models/HistoricalData.js

import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const HistoricalData = sequelize.define('HistoricalData', {
  record_id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    allowNull: false,
    unique: true,
  },
  // The foreign keys (patient_id, screening_id) will be added
  // by the associations we define next.
  previous_hb_value: {
    type: DataTypes.FLOAT,
    defaultValue: 14.0,
  },
  measurement_date: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW,
  },
  treatment_note: {
    type: DataTypes.TEXT,
    defaultValue: '',
  },
}, {
  timestamps: true,
});

// Since there's no complex logic here, we don't need to add static methods for now.

export default HistoricalData;