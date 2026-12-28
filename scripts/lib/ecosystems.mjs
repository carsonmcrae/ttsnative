// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Recognise files that bring in a language, runtime or package manager this project has no
 *   security tooling for.
 * Scope: The project uses npm, uv, Cargo and GitHub Actions. Its phone builds also cover
 *   specific Swift and Gradle projects. Other ecosystems require matching security tooling.
 * Does NOT belong: Listing the files (repo-files.mjs) or reporting them (check-ecosystems.mjs).
 */

/** Each unsupported ecosystem and the file names or extensions that bring it in. */
const UNSUPPORTED = [
  { name: 'PHP', pattern: /(^|\/)composer\.(json|lock)$|\.(php|phtml|phar)$/ },
  { name: 'Ruby', pattern: /(^|\/)Gemfile(\.lock)?$|\.(rb|gemspec)$/ },
  { name: 'Go', pattern: /(^|\/)go\.(mod|sum|work)$|\.go$/ },
  {
    name: 'Java, Kotlin or Scala (JVM)',
    pattern:
      /(^|\/)(pom\.xml|gradlew|gradle\.lockfile|(build|settings)\.gradle(\.kts)?)$|\.(java|kt|kts|scala|jar|aar)$/,
  },
  {
    name: '.NET',
    pattern: /(^|\/)(packages\.config|nuget\.config)$|\.(cs|fs|vb|csproj|fsproj|vbproj|sln)$/i,
  },
  { name: 'Swift or CocoaPods', pattern: /(^|\/)(Package\.swift|Podfile(\.lock)?)$|\.swift$/ },
  { name: 'Dart or Flutter', pattern: /(^|\/)pubspec\.(yaml|lock)$|\.dart$/ },
  { name: 'Elixir or Erlang', pattern: /(^|\/)(mix\.(exs|lock)|rebar\.config)$|\.(ex|exs|erl)$/ },
  { name: 'Perl', pattern: /(^|\/)cpanfile$|\.(pl|pm)$/ },
  { name: 'Lua', pattern: /\.(lua|rockspec)$/ },
  {
    name: 'a JavaScript package manager other than npm',
    pattern: /(^|\/)(yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|deno\.(json|jsonc|lock))$/,
  },
  {
    name: 'a Python package manager other than uv',
    pattern: /(^|\/)(requirements[^/]*\.txt|Pipfile(\.lock)?|poetry\.lock|setup\.py|setup\.cfg)$/,
  },
  {
    name: 'a container image',
    pattern: /(^|\/)(Dockerfile[^/]*|[^/]*\.dockerfile|(docker-)?compose\.ya?ml)$/i,
  },
];

// The phone workflow compiles these exact sources under the native CodeQL jobs. No additional
// Swift package, JVM project or binary dependency is accepted through the native tests.
const phoneSources = new Set([
  'apps/mobile/ios/MobileReader/PhoneDocuments.swift',
  'apps/mobile/tests/PhoneDocumentsTest.swift',
  'apps/mobile/tests/PdfPagesTest.java',
  'apps/mobile/ios/MobileReader/NarrationQueue.swift',
  'apps/mobile/ios/MobileReader/BackgroundNarrator.swift',
  'apps/mobile/tests/NarrationQueueTest.swift',
  'apps/mobile/tests/SpeechQueueTest.java',
]);

/**
 * The files that bring in an ecosystem the project has no security tooling for, with its name.
 * @param {string[]} files repository-relative paths with forward slashes
 * @returns {{ file: string, name: string }[]}
 */
export function unsupportedFiles(files) {
  return files.flatMap((file) => {
    // Mobile CI scans the native clients. Only the Play project has a Maven audit.
    if (
      /^apps\/mobile\/ios\/(?:App|MobileReader\/(?:Reader|Plans|Package))\.swift$/.test(file) ||
      /^apps\/mobile\/android(?:-play)?\/(?:(?:build|settings)\.gradle|src\/com\/ttsnative\/reader\/\w+\.java)$/.test(
        file,
      ) ||
      file === 'apps/mobile/android/offline/com/ttsnative/reader/PhoneStore.java' ||
      file === 'apps/mobile/android-play/test/com/ttsnative/reader/PlayAccessTest.java' ||
      file === 'apps/mobile/android-play/gradle.lockfile'
    )
      return [];
    if (phoneSources.has(file)) return [];
    const match = UNSUPPORTED.find(({ pattern }) => pattern.test(file));
    return match ? [{ file, name: match.name }] : [];
  });
}
