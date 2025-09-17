// file: config/database.js
import { Sequelize } from 'sequelize';

// Use the connection URI from your environment variables
const sequelize = new Sequelize(process.env.POSTGRES_URI, {
  dialect: 'postgres',
  logging: false, // Set to console.log to see SQL queries
});

export default sequelize;