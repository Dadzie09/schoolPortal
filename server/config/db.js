const mysql = require("mysql2/promise");
require("dotenv").config();

const db = process.env.MYSQL_URL
    ? mysql.createPool(
          process.env.MYSQL_URL + (process.env.MYSQL_URL.includes('?') ? '&' : '?') + 'timezone=Z'
      )
    : mysql.createPool({
              host: process.env.DB_HOST || process.env.MYSQLHOST,
              port: process.env.DB_PORT || process.env.MYSQLPORT || 3306,
              user: process.env.DB_USER || process.env.MYSQLUSER,
              password: process.env.DB_PASSWORD || process.env.MYSQLPASSWORD,
              database: process.env.DB_NAME || process.env.MYSQLDATABASE,
              timezone: 'Z',

              waitForConnections: true,
              connectionLimit: 10,
              queueLimit: 0
          });

module.exports = db;