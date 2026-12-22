// Maintainer only. Run with PI_DESKTOP_DOTNET and PI_DESKTOP_CSC from the packaged toolchain.
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const { PI_DESKTOP_DOTNET: dotnet, PI_DESKTOP_CSC: csc } = process.env;
if (!dotnet || !csc) throw new Error("Set PI_DESKTOP_DOTNET and PI_DESKTOP_CSC.");
const runtimes = execFileSync(dotnet, ["--list-runtimes"], { encoding: "utf8" });
const match = runtimes.match(/^Microsoft\.NETCore\.App (10\.0\.\d+) \[(.+)\]/m);
if (!match) throw new Error("Expected the packaged .NET 10 runtime.");
const runtime = join(match[2], match[1]);
const references = readdirSync(runtime).filter(n => !n.endsWith(".Native.dll") && /^(System\..*|netstandard|mscorlib)\.dll$/.test(n));
execFileSync(dotnet, [csc, "-nologo", "-nostdlib", "-deterministic", "-optimize+", "-out:dp-metadata.dll",
  ...references.map(n => "-r:" + join(runtime, n)), "-r:../api-probe/ICSharpCode.Decompiler.dll", "Program.cs"],
  { cwd: import.meta.dirname, stdio: "inherit" });
