FROM node:20-alpine

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY index.js smoke-voice.js gameRooms.js retire-game-rooms.js feed.js pings.js play.js setup-server.js ./

USER node
EXPOSE 8787
CMD ["node", "index.js"]
