// PM2 process config for the Oracle Cloud deployment.
// Usage (from repo root):  pm2 start ops/oracle/ecosystem.config.cjs
//                          pm2 save && pm2 startup
module.exports = {
  apps: [
    {
      name: 'lynqq-api',
      cwd: require('path').join(__dirname, '../../backend'),
      script: 'dist/index.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '1G',
      time: true,
      env: {
        NODE_ENV: 'production',
        PORT: '5001',
      },
      // Keep logs bounded on a small disk.
      out_file: '/var/log/lynqq/api-out.log',
      error_file: '/var/log/lynqq/api-error.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    },
  ],
};
