# Simple Dockerfile for the web proxy
FROM node:18-alpine

# create app directory
WORKDIR /usr/src/app

# install dependencies
COPY package.json package-lock.json ./
RUN npm ci --only=production

# copy source
COPY . .

# expose port
EXPOSE 3000

# runtime environment (PORT may be overridden)
CMD ["node","server.js"]
