
const fs = require("fs");
const path = require("path");

const root = process.cwd();

const folders = [
  // Frontend - MVVM
  "frontend/src/assets/avatars",
  "frontend/src/assets/photos",
  "frontend/src/components",
  "frontend/src/data",
  "frontend/src/models",
  "frontend/src/screens",
  "frontend/src/theme",
  "frontend/src/viewmodels",

  // Backend - Layered Architecture
  "backend/src/config",
  "backend/src/controllers",
  "backend/src/models",
  "backend/src/repositories",
  "backend/src/routes",
  "backend/src/services",
  "backend/src/middleware",
];

const files = [
  "backend/src/config/.gitkeep",
  "backend/src/controllers/.gitkeep",
  "backend/src/models/.gitkeep",
  "backend/src/repositories/.gitkeep",
  "backend/src/routes/.gitkeep",
  "backend/src/services/.gitkeep",
  "backend/src/middleware/.gitkeep",
  "backend/.env.example",
  "backend/.gitignore",
  "frontend/.gitkeep",
];

folders.forEach((folder) => {
  const fullPath = path.join(root, folder);

  fs.mkdirSync(fullPath, { recursive: true });

  console.log("Created folder:", folder);
});

files.forEach((file) => {
  const fullPath = path.join(root, file);

  if (!fs.existsSync(fullPath)) {
    fs.writeFileSync(fullPath, "");
    console.log("Created file:", file);
  }
});

console.log("\nProject structure created successfully!");
