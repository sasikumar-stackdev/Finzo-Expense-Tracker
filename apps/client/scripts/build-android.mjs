import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDir = path.resolve(__dirname, '..');
const androidDir = path.join(clientDir, 'android');

const ALLOWED_TASKS = new Set(['assembleDebug', 'assembleRelease', 'bundleRelease']);
const task = process.argv[2] ?? 'assembleDebug';

if (!ALLOWED_TASKS.has(task)) {
  console.error(`Unsupported Gradle task "${task}". Allowed: ${Array.from(ALLOWED_TASKS).join(', ')}`);
  process.exit(1);
}

if (!existsSync(androidDir)) {
  console.error('Android project not found at apps/client/android. Run "npx cap add android" first.');
  process.exit(1);
}

function getJavaMajorVersion(javaHome) {
  try {
    const releaseFile = path.join(javaHome, 'release');
    if (existsSync(releaseFile)) {
      const text = readFileSync(releaseFile, 'utf8');
      const match = text.match(/JAVA_VERSION="(\d+)/);
      if (match) return Number.parseInt(match[1], 10);
    }
  } catch {
    // ignore
  }
  return null;
}

function findCompatibleJdk(currentJavaHome) {
  if (currentJavaHome) {
    const major = getJavaMajorVersion(currentJavaHome);
    if (major !== null && major >= 17 && major <= 23) {
      return currentJavaHome;
    }
  }

  const candidateRoots = [
    process.env['USERPROFILE'] ? path.join(process.env['USERPROFILE'], '.jdks') : '',
    'C:\\Program Files\\Java',
    'C:\\Program Files\\Eclipse Adoptium',
    'C:\\Program Files\\Microsoft',
    'C:\\Program Files\\Zulu'
  ].filter((dir) => Boolean(dir) && existsSync(dir));

  const homes = [];
  for (const root of candidateRoots) {
    try {
      for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          homes.push(path.join(root, entry.name));
        }
      }
    } catch {
      // ignore
    }
  }
  homes.push('C:\\Program Files\\Android\\Android Studio\\jbr');

  for (const home of homes) {
    if (!existsSync(home)) continue;
    const major = getJavaMajorVersion(home);
    if (major !== null && major >= 17 && major <= 23) {
      return home;
    }
  }
  return currentJavaHome || 'C:\\Program Files\\Android\\Android Studio\\jbr';
}

const isWin = process.platform === 'win32';
const defaultSdk = process.env['LOCALAPPDATA']
  ? path.join(process.env['LOCALAPPDATA'], 'Android', 'Sdk')
  : '';

const env = { ...process.env };
const resolvedJavaHome = findCompatibleJdk(env['JAVA_HOME']);
if (resolvedJavaHome && existsSync(resolvedJavaHome)) {
  env['JAVA_HOME'] = resolvedJavaHome;
  env['PATH'] = `${path.join(resolvedJavaHome, 'bin')}${path.delimiter}${env['PATH'] ?? ''}`;
}
if (!env['ANDROID_HOME'] && defaultSdk && existsSync(defaultSdk)) {
  env['ANDROID_HOME'] = defaultSdk;
}

console.log(`Using JAVA_HOME=${env['JAVA_HOME'] ?? '(default)'}`);
console.log(`Using ANDROID_HOME=${env['ANDROID_HOME'] ?? '(default)'}`);

const gradlewPath = path.join(androidDir, isWin ? 'gradlew.bat' : 'gradlew');

const result = isWin
  ? spawnSync('cmd.exe', ['/c', gradlewPath, task], {
      cwd: androidDir,
      env,
      stdio: 'inherit'
    })
  : spawnSync(gradlewPath, [task], {
      cwd: androidDir,
      env,
      stdio: 'inherit'
    });

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

const hasKeystoreProps = existsSync(path.join(androidDir, 'keystore.properties'));
const outputHints = {
  assembleDebug: path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'debug', 'Fynvo-debug.apk'),
  assembleRelease: path.join(
    androidDir,
    'app',
    'build',
    'outputs',
    'apk',
    'release',
    hasKeystoreProps ? 'Fynvo-release.apk' : 'Fynvo-release-unsigned.apk'
  ),
  bundleRelease: path.join(androidDir, 'app', 'build', 'outputs', 'bundle', 'release', 'Fynvo-release.aab')
};

console.log(`\nFynvo Android build complete (${task}).`);
console.log(`Output: ${outputHints[task]}`);
