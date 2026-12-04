module.exports = {
  apps: [
    {
      name: "hans-techy-md",
      script: "index.js",
      autorestart: true,
      watch: false,
      max_memory_restart: "1500M",
      restart_delay: 3000,
      kill_timeout: 10000,
      env: { NODE_ENV: "production" },
    },
  ],
};
