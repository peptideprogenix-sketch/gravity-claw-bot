FROM node:20-slim

WORKDIR /app

# Install native dependencies required for better-sqlite3 build
RUN apt-get update && apt-get install -y python3 make g++ && rm -rf /var/lib/apt/lists/*

# Copy package files and install
COPY package*.json ./
RUN npm ci

# Copy the rest of the application
COPY . .

# Start the bot
CMD ["npm", "start"]
