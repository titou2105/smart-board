// Prépare le projet sur une nouvelle machine : crée le fichier d'environnement à partir de .env.example,
// en mode mock, pour que l'app tourne tout de suite sans clé ni carte bancaire.
// Copié dans chaque projet sous scripts/setup.mjs (skill nouveau-projet), lancé par « npm run setup ».
// Ne remplace jamais un fichier existant : tes vraies clés restent intactes.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const EXAMPLE = ".env.example";

/** Next.js lit .env.local ; les autres projets lisent .env. */
function envFileName() {
  try {
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    return deps.next ? ".env.local" : ".env";
  } catch {
    return ".env";
  }
}

/** Remplit les variables « …_PROVIDER » vides avec « mock » ; laisse les autres telles quelles. */
export function withMockDefaults(example) {
  return example
    .split("\n")
    .map((line) => (/^\s*[A-Z0-9_]+_PROVIDER\s*=\s*$/.test(line) ? line.replace(/=\s*$/, "=mock") : line))
    .join("\n");
}

/** Les variables encore vides : ce qui reste à remplir à la main pour passer au réel. */
export function emptyKeys(content) {
  return content
    .split("\n")
    .filter((line) => /^\s*[A-Z0-9_]+\s*=\s*$/.test(line))
    .map((line) => line.split("=")[0].trim());
}

function main() {
  if (!existsSync(EXAMPLE)) {
    console.log(`Pas de ${EXAMPLE} : rien à préparer.`);
    return;
  }
  const target = envFileName();
  const content = withMockDefaults(readFileSync(EXAMPLE, "utf8"));
  try {
    writeFileSync(target, content, { flag: "wx" }); // « wx » : échoue si le fichier existe, donc jamais d'écrasement
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    console.log(`${target} existe déjà : je n'y touche pas.`);
    return;
  }
  console.log(`${target} créé en mode mock : l'app fonctionne sans clé.`);
  const missing = emptyKeys(content);
  if (missing.length) console.log(`À remplir plus tard pour passer au réel : ${missing.join(", ")}`);
}

// Lancé directement (npm run setup) : on exécute ; importé (tests) : on n'exécute rien.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
