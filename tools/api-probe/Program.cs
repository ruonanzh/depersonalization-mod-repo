using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection.Metadata;
using System.Text;
using System.Threading;
using ICSharpCode.Decompiler;
using ICSharpCode.Decompiler.CSharp;
using ICSharpCode.Decompiler.Disassembler;
using ICSharpCode.Decompiler.Metadata;
using ICSharpCode.Decompiler.TypeSystem;

static class ApiProbe
{
    // `--dll *` = `--managed` 下**非框架**的 DLL：排除引擎/.NET 框架（它们占 Managed 的大多数），
    // 而不是把几百个 DLL 全扫一遍。这里**不得**写任何具体游戏的程序集名：
    // 本工具会被复制到别的游戏仓，游戏名只允许出现在调用方（扩展 / 手跑命令）里。
    static readonly string[] FrameworkDllPrefixes =
    {
        "UnityEngine", "Unity.", "UnityEditor", "System", "mscorlib", "netstandard",
        "Microsoft.", "Mono.", "nunit", "JetBrains", "Bee.", "PlayerConnection",
        "Newtonsoft", "com.unity",
    };
    static bool IsFrameworkDll(string file) =>
        FrameworkDllPrefixes.Any(p => Path.GetFileName(file).StartsWith(p, StringComparison.OrdinalIgnoreCase));

    static int Main(string[] args)
    {
        // Windows：.NET 默认按控制台代码页（GBK/CP437）写 stdout，而调用方按 UTF-8 解码 → 非 ASCII 会乱码。
        try { Console.OutputEncoding = System.Text.Encoding.UTF8; } catch { }
        if (args.Length == 2 && args[0] == "--runtime-hierarchy")
        {
            var rows = new Dictionary<string,string>();
            foreach (var file in new[] { "Project.Scripts.Runtime.dll.bytes", "Project.Data.Runtime.dll.bytes", "aot_meta/Project.Plugins.dll.bytes" })
            {
                var path = Path.Combine(args[1], file);
                if (!File.Exists(path)) continue;
                using var pe = new PEFile(path);
                var resolver = new UniversalAssemblyResolver(path, false, pe.Metadata.DetectTargetFrameworkId());
                resolver.AddSearchDirectory(args[1]);
                var dc = new CSharpDecompiler(pe, resolver, new DecompilerSettings());
                foreach (var type in dc.TypeSystem.MainModule.TypeDefinitions)
                {
                    var parent = type.DirectBaseTypes.FirstOrDefault(b => b.Kind != TypeKind.Interface);
                    if (!rows.TryAdd(type.FullName, parent?.FullName ?? "")) rows[type.FullName] = "";
                    foreach (var field in type.Fields)
                        rows["#" + type.FullName + "." + field.Name] = TypeName(field.Type);
                }
            }
            Console.WriteLine(System.Text.Json.JsonSerializer.Serialize(rows));
            return 0;
        }
        var opt = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var missing = new List<string>();
        // 有值的 flag（其余视为开关：目前没有）；与 S6 一致：末尾缺值不再默默当 "true"。
        for (int i = 0; i < args.Length; i++)
        {
            if (!args[i].StartsWith("--")) continue;
            var key = args[i].Substring(2);
            if (i + 1 < args.Length && !args[i + 1].StartsWith("--")) { opt[key] = args[++i]; continue; }
            opt[key] = "true";
            missing.Add(key);
        }
        var known = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            { "managed", "action", "dll", "target", "member", "limit", "offset", "out", "budget", "result-codes", "page-bytes", "page-lines", "target-dll", "access" };
        var unknown = opt.Keys.Where(k => !known.Contains(k)).OrderBy(k => k, StringComparer.Ordinal).ToList();
        if (unknown.Count > 0 || missing.Count > 0)
        {
            foreach (var k in unknown)
                Console.Error.WriteLine($"api-probe: unknown option --{k} (known: {string.Join(" ", known.OrderBy(x => x, StringComparer.Ordinal))})");
            foreach (var k in missing)
                Console.Error.WriteLine($"api-probe: option --{k} needs a value");
            return 2;
        }
        var managed = Get(opt, "managed");
        var action = Get(opt, "action");
        var dllArg = Get(opt, "dll");
        if (dllArg == null || dllArg.Split(',').Any(string.IsNullOrWhiteSpace))
        {
            Console.Error.WriteLine("api-probe: --dll is required (a DLL name without .dll, a comma list, an absolute path, or '*' for every non-framework DLL under --managed)");
            return 2;
        }
        var target = Get(opt, "target");
        var member = Get(opt, "member");
        bool refs = action == "references";
        bool paged = refs || action is "search" or "strings";
        bool body = action is "members" or "decompile" or "il";
        var targetDll = Get(opt, "target-dll");
        var access = Get(opt, "access");
        if (!refs && (targetDll != null || access != null) ||
            refs && (string.IsNullOrWhiteSpace(target) || string.IsNullOrWhiteSpace(member)) ||
            targetDll != null && (string.IsNullOrWhiteSpace(targetDll) || targetDll.IndexOfAny(",\\/:*?\0\r\n".ToCharArray()) >= 0) ||
            access is not (null or "all" or "call" or "read" or "write" or "address" or "method_ref"))
        {
            Console.Error.WriteLine("api-probe: references requires --target and --member; --target-dll must be an exact name and --access must be all, call, read, write, address or method_ref");
            return 2;
        }
        if (!int.TryParse(Get(opt, "limit") ?? "2000", out int limit) || limit < 1 || limit > 2000 ||
            !int.TryParse(Get(opt, "offset") ?? "0", out int offset) || offset < 0 ||
            !int.TryParse(Get(opt, "page-lines") ?? "2000", out int pageLines) || pageLines <= 0 ||
            (!paged && !body && opt.ContainsKey("offset")) || (member != null && !refs && action is not ("decompile" or "il")) ||
            (target != null && string.IsNullOrWhiteSpace(target)) || (member != null && string.IsNullOrWhiteSpace(member)))
        {
            Console.Error.WriteLine("api-probe: invalid arguments (limit 1-2000, offset >= 0 for all inspection actions, member for decompile/il/references)");
            return 2;
        }
        if (managed == null || action == null)
        {
            Console.Error.WriteLine("usage: api-probe --managed <dir> --dll <name[,name]|path|*> --action <search|members|decompile|il|strings|references|dump> [--access <kind>] [--target-dll <name>] [--target <t>] [--member <m>] [--limit N] [--offset N] [--out <dir> --budget <bytes>]");
            return 2;
        }
        if (!refs && action is not ("search" or "members" or "decompile" or "il" or "strings" or "dump"))
        {
            Console.Error.WriteLine($"api-probe: unknown action '{action}' (known: search members decompile il strings references dump)");
            return 2;
        }
        // `dump` writes a tree instead of answering about one type.
        var outDir = Get(opt, "out");
        long budget = long.TryParse(Get(opt, "budget"), out var bg) ? bg : 0;
        if (action == "dump")
        {
            if (string.IsNullOrWhiteSpace(outDir))
            { Console.Error.WriteLine("api-probe: action 'dump' needs --out <dir>"); return 2; }
        }
        else if (outDir != null)
        {
            Console.Error.WriteLine($"api-probe: --out is only used by action 'dump' (action is '{action}')");
            return 2;
        }
        // A2：需要类型名的 action 没给 --target → 这是调用方式错，不是「没找到」。
        if (action is "members" or "decompile" or "il" && string.IsNullOrWhiteSpace(target))
        {
            Console.Error.WriteLine($"api-probe: action '{action}' needs --target <TypeName>");
            return 2;
        }
        // Extension only. Keep the standalone CLI's original exit codes.
        bool detailed = Get(opt, "result-codes") == "detailed";
        var unmatched = new List<string>();
        var dlls = ResolveDlls(managed, dllArg, unmatched);
        if (dlls.Count == 0) { Console.Error.WriteLine($"api-probe: no DLL matched '{dllArg}' under {managed}"); return detailed ? 4 : 1; }
        bool incomplete = unmatched.Count > 0;
        if (incomplete)
            Console.Error.WriteLine($"api-probe: --dll matched nothing for: {string.Join(", ", unmatched)} (searched under {managed})");

        if (!int.TryParse(Get(opt, "page-bytes") ?? "51200", out int pageBytes) || pageBytes <= 0)
        {
            Console.Error.WriteLine("api-probe: invalid page byte budget");
            return 2;
        }
        var outLines = new List<string>();
        var checkedDlls = new List<string>();
        var matchedDlls = new List<string>();
        var failed = new List<string>(unmatched.Distinct(StringComparer.Ordinal));
        string Label(string dll) => Path.GetDirectoryName(dll) == Path.TrimEndingDirectorySeparator(Path.GetFullPath(managed))
            ? Path.GetFileName(dll) : dll;
        // Each DLL can appear in both checked and matched. Unresolved selectors
        // can appear in both requested and failed. Reserve space before paging.
        if (detailed && paged)
        {
            int labels = dlls.Sum(dll => Encoding.UTF8.GetByteCount(Label(dll)) + 2);
            int request = Encoding.UTF8.GetByteCount(dllArg);
            int failures = labels + failed.Sum(name => Encoding.UTF8.GetByteCount(name) + 2);
            pageLines -= 5; // Scope, checked, matched and two optional partial-coverage lines.
            pageBytes -= 512 + Math.Min(request, ScopeListBytes) + 2 * Math.Min(labels, ScopeListBytes)
                + Math.Min(failures, ScopeListBytes);
        }
        References.Result scan = null;
        if (refs)
        {
            var definitions = targetDll == null ? dlls : ResolveDlls(managed, targetDll);
            if (definitions.Count == 0)
            {
                Console.Error.WriteLine($"api-probe: target DLL not found: {targetDll}");
                return detailed ? 4 : 1;
            }
            scan = References.Scan(managed, definitions, dlls, target, member, access);
            if (scan.Code == 2)
            {
                Console.Error.WriteLine("INVALID_API_ACCESS: Choose an access kind compatible with the target member.");
                return 2;
            }
            if (scan.Code is 3 or 6 && !incomplete)
            {
                Console.WriteLine(scan.Code == 3 ? "WARN: Target member not found." :
                    "WARN: The target type exists in multiple assemblies.");
                Console.WriteLine(string.Join("\n", scan.Headers));
                return detailed ? scan.Code : 1;
            }
            foreach (var error in scan.Errors) Console.Error.WriteLine(error);
            pageBytes -= 512 + scan.Headers.Sum(line => Encoding.UTF8.GetByteCount(line) + 1);
            pageLines -= scan.Headers.Count + 2 + (scan.Code == 5 ? 1 : 0); // Counts, note and possible PARTIAL.
        }
        var page = paged ? new MatchPage(offset, limit, pageBytes, pageLines) : null;
        var linePage = body ? new LinePage(offset, limit) : null;
        int failedDlls = 0;                                  // A4：单个 DLL 解析异常不能当成正常内容
        if (action == "dump")
            return DumpAll(dlls, managed, outDir!, budget);
        foreach (var dll in dlls)
        {
            var label = Label(dll);
            try
            {
                if (refs)
                {
                    if (!scan.Hits.TryGetValue(dll, out var rows))
                    {
                        failedDlls++;
                        failed.Add(label);
                        continue;
                    }
                    page.Add(label, action, target, rows.Count, i => rows[i].Text, i => rows[i].Sites);
                    checkedDlls.Add(label);
                    if (rows.Count > 0) matchedDlls.Add(label);
                    continue;
                }
                var lines = RunOne(dll, managed, action, target, member, label);
                if (paged) page.Add(label, action, target, lines.Count, i => lines[i]);
                else if (lines.Count > 0) linePage.Add(lines);
                checkedDlls.Add(label);
                if (lines.Count > 0) matchedDlls.Add(label);
            }
            catch (Exception ex)
            {
                failedDlls++;
                failed.Add(label);
                if (detailed) Console.Error.WriteLine($"{Path.GetFileName(dll)}: {ex.Message}");
                else outLines.Add($"## {Path.GetFileName(dll)}\n# ERROR: {ex.Message}");
            }
        }
        if (!refs && detailed && failedDlls == dlls.Count) return 1;
        if (paged && !page.Finish(outLines))
        {
            Console.Error.WriteLine("api-probe: a single match exceeds the output budget");
            return 1;
        }
        bool partial = (detailed || refs) && (incomplete || failedDlls > 0 || scan?.Code == 5);
        bool missed = body && matchedDlls.Count == 0;
        bool noMatches = paged ? page.Total == 0 : missed;
        if (refs)
        {
            outLines.Insert(1, $"# References: groups_returned={page.Shown}, sites_returned={page.Sites} (sum of count on this page)");
            outLines.InsertRange(0, scan.Headers);
            if (scan.Code == 5 && failedDlls == 0)
                outLines.Add("PARTIAL: Some method bodies or member references could not be inspected.");
            outLines.Add(noMatches
                ? "NOTE: Zero static references do not prove that the member is unused. Reflection, dynamic dispatch, or indirect calls may be missed."
                : "NOTE: Static references only. Runtime and indirect accesses may be missed.");
        }
        else if (partial && noMatches)
            outLines.Add($"# No matches in {dlls.Count - failedDlls} successfully inspected DLL(s) for target='{target}' member='{member}'.");
        else if (paged && noMatches)
            outLines.Add($"# {action}: 0 match(es) for '{target}' in {dlls.Count} DLL(s) - this is a legal empty result");
        if (missed && outLines.Count == 0)
        {
            // A1/A3：不再只是一句 "no result" —— 告诉它搜过哪些 DLL、类型可能在哪、能不能换个 --dll。
            outLines.Add((detailed ? "# " : "# ERROR: ") + $"no result for target='{target}' member='{member}' in {dlls.Count} DLL(s)");
            outLines.Add($"#   searched: {string.Join(", ", dlls.Select(Path.GetFileName))}");
            var all = ResolveDlls(managed, "*");
            if (all.Count > dlls.Count)
            {
                var others = all.Select(DllStem).Where(n => !dlls.Select(DllStem).Contains(n, StringComparer.OrdinalIgnoreCase)).ToList();
                outLines.Add($"#   the type may live in another DLL - pass --dll <name> or --dll '*' (other non-framework DLLs: {string.Join(", ", others.Take(8))}{(others.Count > 8 ? ", ..." : "")})");
            }
            else outLines.Add("#   --dll '*' already scanned every non-framework DLL under --managed; check the type name (search with a shorter substring)");
            var sug = SuggestTypes(dlls, managed, target);
            if (sug.Count > 0) outLines.Add($"#   did you mean: {string.Join(", ", sug)}?");
        }

        if (detailed)
        {
            var requested = ScopeList(dllArg.Split(','), ",");
            var scope = $"# Scope: requested={requested}, checked={checkedDlls.Count}, matched={matchedDlls.Count}, failed={failed.Count}\n" +
                $"# Checked DLLs: {ScopeList(checkedDlls)}\n" +
                $"# Matched DLLs: {ScopeList(matchedDlls)}\n";
            if (partial)
            {
                scope += $"# Failed DLLs: {ScopeList(failed)}\nNOTE: Results cover only the successfully checked DLLs.\n";
                if (noMatches) scope += "NOTE: Zero matches do not prove that the name is absent or safe to reuse.\n";
            }
            Console.Write(scope);
            pageBytes -= Encoding.UTF8.GetByteCount(scope);
            pageLines -= scope.Count(c => c == '\n');
        }
        if (body && !missed)
        {
            if (!linePage.Finish(outLines, pageBytes, pageLines, detailed || opt.ContainsKey("offset")))
            {
                Console.Error.WriteLine("api-probe: A single body line exceeds the output limit. Select a specific member or inspect a smaller target.");
                return 1;
            }
        }
        var text = string.Join("\n", outLines);
        Console.Write(text);
        if (body) Console.Write("\n");
        else if (!text.EndsWith("\n")) Console.WriteLine();
        // exit 1 = 参数合法但目标不存在 / 有 DLL 解析失败；0 = 成功（含「合法空结果」，那也有 # WARNING）
        if (partial) return 5;
        if (detailed && missed) return 3;
        if (failedDlls > 0) return 1;
        return outLines.Count > 0 && outLines[0].StartsWith("# ERROR:") ? 1 : 0;
    }

    const int ScopeListBytes = 1024;

    static string ScopeList(IEnumerable<string> names, string separator = ", ")
    {
        var list = new StringBuilder();
        int remaining = ScopeListBytes - 5; // leave room for ", ..."
        foreach (var name in names)
        {
            if (list.Length > 0) list.Append(separator);
            remaining -= Encoding.UTF8.GetByteCount(name);
            if (remaining < 0) return list.Append("...").ToString();
            list.Append(name);
            remaining -= separator.Length;
        }
        return list.Length == 0 ? "none" : list.ToString();
    }

    /// 只在「什么都没找到」时算一次：给出拼写最接近的类型名（避免 agent 以为游戏里没有）
    static List<string> SuggestTypes(List<string> dlls, string managed, string target, int max = 3)
    {
        var w = (target ?? "").Trim();
        var res = new List<string>();
        if (w.Length == 0) return res;
        foreach (var dll in dlls)
        {
            if (res.Count >= max) break;
            try
            {
                var pe = new PEFile(dll);
                var resolver = new UniversalAssemblyResolver(dll, false, pe.Metadata.DetectTargetFrameworkId());
                resolver.AddSearchDirectory(managed);
                var dc = new CSharpDecompiler(pe, resolver, new DecompilerSettings());
                foreach (var t in dc.TypeSystem.MainModule.TypeDefinitions)
                {
                    if (res.Count >= max) break;
                    var n = t.Name;
                    if (n.Equals(w, StringComparison.Ordinal)) continue;
                    if (n.IndexOf(w, StringComparison.OrdinalIgnoreCase) >= 0 || w.IndexOf(n, StringComparison.OrdinalIgnoreCase) >= 0
                        || Levenshtein(n.ToLowerInvariant(), w.ToLowerInvariant()) <= 2)
                        res.Add(t.FullName);
                }
            }
            catch { }
        }
        return res;
    }

    static int Levenshtein(string a, string b)
    {
        var d = new int[a.Length + 1, b.Length + 1];
        for (int i = 0; i <= a.Length; i++) d[i, 0] = i;
        for (int j = 0; j <= b.Length; j++) d[0, j] = j;
        for (int i = 1; i <= a.Length; i++)
            for (int j = 1; j <= b.Length; j++)
            {
                var cost = a[i - 1] == b[j - 1] ? 0 : 1;
                d[i, j] = Math.Min(Math.Min(d[i - 1, j] + 1, d[i, j - 1] + 1), d[i - 1, j - 1] + cost);
            }
        return d[a.Length, b.Length];
    }

    static string Get(Dictionary<string, string> o, string k) => o.TryGetValue(k, out var v) ? v : null;

    static string LogicalName(string path) =>
        path.EndsWith(".dll.bytes", StringComparison.OrdinalIgnoreCase) ? path[..^6] : path;

    static IEnumerable<string> Assemblies(string dir) => Directory.EnumerateFiles(dir)
        .Where(path => LogicalName(path).EndsWith(".dll", StringComparison.OrdinalIgnoreCase));
    static string DllStem(string x)
    {
        var n = LogicalName(Path.GetFileName(x));
        return n.EndsWith(".dll", StringComparison.OrdinalIgnoreCase) ? n.Substring(0, n.Length - 4) : n;
    }

    static List<string> ResolveDlls(string managed, string dllArg, List<string> unmatched = null)
    {
        var directories = new Dictionary<string, string[]>();
        string[] Files(string directory)
        {
            if (directories.TryGetValue(directory, out var files)) return files;
            try
            {
                return directories[directory] = Assemblies(directory)
                    .OrderBy(x => x, StringComparer.OrdinalIgnoreCase)
                    .ThenBy(x => x, StringComparer.Ordinal).ToArray();
            }
            catch (Exception e)
            {
                Console.Error.WriteLine($"api-probe: cannot list '*.dll' under '{directory}': {e.Message}");
                return directories[directory] = Array.Empty<string>();
            }
        }
        managed = Path.GetFullPath(managed);
        var list = new List<string>();
        foreach (var raw in dllArg.Split(','))
        {
            var token = raw.Trim();
            var bytesOnly = token.EndsWith(".dll.bytes", StringComparison.OrdinalIgnoreCase);
            var n = LogicalName(token);
            var pattern = n.EndsWith(".dll", StringComparison.OrdinalIgnoreCase) ? n : n + ".dll";
            int before = list.Count;
            if (token == "*")
            {
                list.AddRange(Files(managed).Where(p => !IsFrameworkDll(p)));
            }
            else
            {
                var full = Path.GetFullPath(pattern, managed);
                var file = Path.GetFileName(full);
                var candidates = Files(Path.GetDirectoryName(full))
                    .Where(p => !bytesOnly || p.EndsWith(".bytes", StringComparison.OrdinalIgnoreCase));
                if (file.Contains('*'))
                {
                    list.AddRange(candidates.Where(p => System.IO.Enumeration.FileSystemName.MatchesSimpleExpression(
                        file, LogicalName(Path.GetFileName(p)), ignoreCase: true)));
                }
                else
                {
                    var match = candidates.FirstOrDefault(p =>
                        string.Equals(file, LogicalName(Path.GetFileName(p)), StringComparison.OrdinalIgnoreCase));
                    if (match != null) list.Add(match);
                }
            }
            if (list.Count == before) unmatched?.Add(token);
        }
        return list.Distinct(OperatingSystem.IsWindows() ? StringComparer.OrdinalIgnoreCase : StringComparer.Ordinal).ToList();
    }

    /// `dump`：每个 DLL 一份可 grep 的树，一个顶层类型一个文件。
    /// 与 sts2 那份独立转储脚本相同的两条取舍：跳过嵌套类型（单独反编译会输出父类型整份副本）
    /// 与名字含 `<>` 的编译器生成类型（lambda 已内联在父类型里）。
    static int DumpAll(List<string> dlls, string managed, string outRoot, long budget)
    {
        long totalBytes = 0;
        int totalFiles = 0;
        var summaries = new List<string>();
        // What produced this tree. The caller records it in its MANIFEST; an
        // empty version field would look like a defect rather than "unknown".
        var decompiler = typeof(CSharpDecompiler).Assembly.GetName();
        Console.WriteLine($"# tool {decompiler.Name} {decompiler.Version}");
        foreach (var dll in dlls)
        {
            var asm = DllStem(dll);
            var asmOut = Path.Combine(outRoot, asm);
            int ok = 0, skipped = 0, failed = 0;
            long bytes = 0;
            try
            {
                var pe = new PEFile(dll);
                var resolver = new UniversalAssemblyResolver(dll, false, pe.Metadata.DetectTargetFrameworkId());
                resolver.AddSearchDirectory(managed);
                var settings = new DecompilerSettings { ThrowOnAssemblyResolveErrors = false };
                var dc = new CSharpDecompiler(pe, resolver, settings);
                foreach (var t in dc.TypeSystem.MainModule.TypeDefinitions)
                {
                    var full = t.FullName;
                    if (full.Contains("<>") || full.StartsWith("<")) { skipped++; continue; }
                    if (t.DeclaringType != null) { skipped++; continue; }
                    var safe = System.Text.RegularExpressions.Regex.Replace(full, @"[^A-Za-z0-9_.\-]", "_");
                    var parts = safe.Split('.');
                    var file = parts.Length > 1
                        ? Path.Combine(asmOut, Path.Combine(parts[..^1]), parts[^1] + ".cs")
                        : Path.Combine(asmOut, safe + ".cs");
                    try
                    {
                        var code = dc.DecompileTypeAsString(t.FullTypeName);
                        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
                        File.WriteAllText(file, code);
                        ok++;
                        bytes += System.Text.Encoding.UTF8.GetByteCount(code);
                    }
                    catch (Exception e)
                    {
                        failed++;
                        if (failed <= 5) Console.WriteLine($"# FAIL {full}: {e.GetType().Name}: {e.Message}");
                    }
                }
            }
            catch (Exception e)
            {
                Console.Error.WriteLine($"api-probe: cannot read {dll}: {e.Message}");
                return 1;
            }
            totalFiles += ok;
            totalBytes += bytes;
            Console.WriteLine($"# {asm}: {ok} files, {bytes / 1024} KB, skipped {skipped}, failed {failed}");
            summaries.Add(
                $"{{\"assembly\":\"{asm}\",\"files\":{ok},\"bytes\":{bytes},\"skipped\":{skipped},\"failed\":{failed},\"sha256\":\"{Sha256File(dll)}\"}}");
            if (budget > 0 && totalBytes > budget)
            {
                Console.Error.WriteLine($"api-probe: dump is already {totalBytes} bytes and --budget is {budget}");
                return 1;
            }
        }
        Console.WriteLine($"# summary {string.Join(" ", summaries)}");
        Console.WriteLine($"# total {totalFiles} files, {totalBytes / 1048576} MB");
        return 0;
    }

    static string Sha256File(string path)
    {
        using var sha = System.Security.Cryptography.SHA256.Create();
        using var fs = File.OpenRead(path);
        return Convert.ToHexString(sha.ComputeHash(fs)).ToLowerInvariant();
    }

    static List<string> RunOne(string dll, string managed, string action, string target, string member, string label)
    {
        var pe = new PEFile(dll);
        var resolver = new UniversalAssemblyResolver(dll, false, pe.Metadata.DetectTargetFrameworkId());
        resolver.AddSearchDirectory(managed);
        var dc = new CSharpDecompiler(pe, resolver, new DecompilerSettings());
        return action switch
        {
            "search" => Search(dc, target),
            "members" => Members(label, dc, target),
            "decompile" => Decompile(label, dc, target, member),
            "il" => Il(label, pe, dc, target, member),
            "strings" => Strings(dll, target),
            _ => new List<string> { $"// unknown action '{action}'" },
        };
    }

    static ITypeDefinition FindType(CSharpDecompiler dc, string name)
    {
        if (name == null) return null;
        var types = dc.TypeSystem.MainModule.TypeDefinitions.ToList();
        return types.FirstOrDefault(t => t.FullName == name)
            ?? types.FirstOrDefault(t => t.Name == name)
            ?? types.FirstOrDefault(t => t.FullName.EndsWith("." + name));
    }

    static string KindName(SymbolKind k) => k switch
    {
        SymbolKind.Field => "field",
        SymbolKind.Method => "method",
        SymbolKind.Property => "property",
        SymbolKind.Event => "event",
        SymbolKind.Constructor => "ctor",
        _ => k.ToString().ToLowerInvariant()
    };

    static string TypeName(IType type)
    {
        if (type is ByReferenceType byRef) return "ref " + TypeName(byRef.ElementType);
        if (type is ArrayType array) return TypeName(array.ElementType) + "[" + new string(',', array.Dimensions - 1) + "]";
        if (type is PointerType pointer) return TypeName(pointer.ElementType) + "*";
        if (type.TypeArguments.Count == 0) return type.FullName;
        var outer = type.DeclaringType;
        var name = outer == null ? type.FullName : TypeName(outer) + "." + type.Name;
        var args = type.TypeArguments.Skip(outer?.TypeParameterCount ?? 0).Select(TypeName).ToList();
        return args.Count == 0 ? name : name + "<" + string.Join(", ", args) + ">";
    }

    static string ParameterSig(IParameter parameter)
    {
        var modifier = parameter.ReferenceKind switch
        {
            ReferenceKind.Ref => "ref ",
            ReferenceKind.Out => "out ",
            ReferenceKind.In => "in ",
            ReferenceKind.RefReadOnly => "ref readonly ",
            _ => parameter.IsParams ? "params " : ""
        };
        var type = parameter.Type is ByReferenceType byRef ? byRef.ElementType : parameter.Type;
        return modifier + TypeName(type) + " " + parameter.Name;
    }

    static string Sig(IMember m) => Sig(m, false);

    static string Sig(IMember m, bool qualified)
    {
        var kind = KindName(m.SymbolKind);
        var name = m.Name;
        if (qualified)
        {
            kind = kind.ToUpperInvariant();
            name = m.DeclaringType.FullName + "." + name;
        }
        var result = TypeName(m.ReturnType);
        if (m is IMethod meth)
        {
            if (meth.TypeParameters.Count > 0)
                name += "<" + string.Join(", ", meth.TypeParameters.Select(t => t.Name)) + ">";
            name += "(" + string.Join(", ", meth.Parameters.Select(ParameterSig)) + ")";
        }
        else if (m is IProperty prop)
        {
            if (prop.IsIndexer) name += "[" + string.Join(", ", prop.Parameters.Select(ParameterSig)) + "]";
            var get = prop.CanGet ? "get; " : "";
            var set = !prop.CanSet ? "" : prop.Setter.IsInitOnly ? "init; " : "set; ";
            name += " { " + get + set + "}";
        }
        return $"{kind} {result} {name}";
    }

    // 成员解析：先按名字直接找；找不到时把 get_X/set_X（属性）与 add_X/remove_X（事件）映射回去
    // （IProperty/IEvent 是成员，但访问器方法不在 ITypeDefinition.Methods 里，模型常直接写 get_X）。
    static List<IMember> ResolveMembers(ITypeDefinition type, string name)
    {
        var direct = type.Members.Where(m => m.Name == name).Cast<IMember>().ToList();
        if (direct.Count > 0) return direct;
        if (name != null && (name.StartsWith("get_") || name.StartsWith("set_")))
        {
            var prop = name.Substring(4);
            var props = type.Properties.Where(p => p.Name == prop).Cast<IMember>().ToList();
            if (props.Count > 0) return props;
        }
        if (name != null && (name.StartsWith("add_") || name.StartsWith("remove_")))
        {
            var ev = name.Substring(name.StartsWith("add_") ? 4 : 7);
            var evs = type.Events.Where(e => e.Name == ev).Cast<IMember>().ToList();
            if (evs.Count > 0) return evs;
        }
        return new List<IMember>();
    }

    // IL 需要方法句柄：属性/事件的访问器从 getter/setter 拿。
    static List<IMethod> ResolveMethods(ITypeDefinition type, string name)
    {
        var direct = type.Methods.Where(m => m.Name == name).ToList();
        if (direct.Count > 0) return direct;
        if (name != null && (name.StartsWith("get_") || name.StartsWith("set_")))
        {
            var prop = name.Substring(4);
            foreach (var p in type.Properties.Where(p => p.Name == prop))
            {
                var acc = name.StartsWith("get_") ? p.Getter : p.Setter;
                if (acc != null) direct.Add(acc);
            }
        }
        return direct;
    }

    // One cursor over the ordered DLLs. Keep counting after the page fills so
    // the summary covers the whole query, but retain only complete visible rows.
    // A body cursor counts physical lines across all DLLs, including blank lines.
    // Keep the first visible row of each DLL together with its header.
    sealed class LinePage(int offset, int limit)
    {
        readonly List<(string Header, string Line)> rows = new();
        int total;

        public void Add(List<string> output)
        {
            var header = output[0];
            using var reader = new StringReader(string.Join("\n", output.Skip(1)));
            while (reader.ReadLine() is string line)
            {
                if (total++ < offset || rows.Count >= limit) continue;
                rows.Add((header, line));
                header = null;
            }
        }

        public bool Finish(List<string> output, int bytes, int lines, bool explicitPage)
        {
            int Size(string line) => Encoding.UTF8.GetByteCount(line) + 1;
            var start = output.Count;
            foreach (var row in rows)
            {
                if (row.Header != null) output.Add(row.Header);
                output.Add(row.Line);
            }
            bytes -= output.Sum(Size);
            lines -= output.Count;
            // Unpaged CLI callers hash the original IL, without a summary.
            if (!explicitPage && rows.Count == total && lines >= 0 && bytes >= 0) return true;
            for (int shown = rows.Count; shown >= 0; shown--)
            {
                int last = offset + shown;
                string next = last < total ? last.ToString() : "none";
                string summary = $"# Page: returned={shown}, total={total}, offset={offset}, next_offset={next}";
                string footer = last < total ? $"Next page: offset={next}." : null;
                if (shown == 0 && last < total) return false;
                if (lines >= (footer == null ? 1 : 2) && bytes >= Size(summary) + (footer == null ? 0 : Size(footer)))
                {
                    output.Insert(start, summary);
                    if (footer != null) output.Add(footer);
                    return true;
                }
                if (shown == 0) break;
                var row = rows[shown - 1];
                int remove = row.Header == null ? 1 : 2;
                output.RemoveRange(output.Count - remove, remove);
                lines += remove;
                bytes += Size(row.Line) + (row.Header == null ? 0 : Size(row.Header));
            }
            return false;
        }
    }

    sealed class MatchPage(int offset, int limit, int byteBudget, int lineBudget)
    {
        readonly List<string> lines = new();
        int remaining = byteBudget - 160; // reserve the page summary
        int remainingLines = lineBudget - 1;
        public int Total { get; private set; }
        int shown;
        public int Shown => shown;
        public long Sites { get; private set; }
        bool full;

        public void Add(string label, string action, string target, int countInDll, Func<int,string> row, Func<int,int> sites = null)
        {
            if (countInDll == 0) return;
            int skip = Math.Max(0, offset - Total);
            Total += countInDll;
            if (full) return;
            if (skip >= countInDll) return;
            var header = $"## {label} - {action} '{target}' (dll_total={countInDll}, dll_returned=";

            int start = lines.Count;
            // Charge the header once with its first match, only against physical output budgets.
            int used = Encoding.UTF8.GetByteCount(header) + limit.ToString().Length + 2;
            int usedLines = 1 + header.Count(c => c == '\n');
            int count = 0;
            for (int i = skip; i < countInDll; i++)
            {
                var line = row(i);
                used += Encoding.UTF8.GetByteCount(line) + 1;
                usedLines += 1 + line.Count(c => c == '\n');
                if (shown >= limit || usedLines > remainingLines || used > remaining)
                {
                    full = true;
                    break;
                }
                remaining -= used;
                remainingLines -= usedLines;
                used = 0;
                usedLines = 0;
                lines.Add(line);
                Sites += sites?.Invoke(i) ?? 0;
                count++;
                shown++;
            }
            if (count == 0) return;
            header += $"{count})";
            lines.Insert(start, header);
        }

        public bool Finish(List<string> output)
        {
            if (shown == 0 && Total > offset) return false;
            int last = offset + shown;
            string next = last < Total ? last.ToString() : "none";
            output.Insert(0, $"# Page: returned={shown}, total={Total}, offset={offset}, next_offset={next}");
            output.AddRange(lines);
            return true;
        }
    }

    static List<string> Search(CSharpDecompiler dc, string target)
    {
        var t = target ?? "";
        var hits = new List<string>();
        foreach (var type in dc.TypeSystem.MainModule.TypeDefinitions)
        {
            if (type.FullName.IndexOf(t, StringComparison.OrdinalIgnoreCase) >= 0) hits.Add($"TYPE  {type.FullName}");
            foreach (var m in type.Members)
                if (m.Name.IndexOf(t, StringComparison.OrdinalIgnoreCase) >= 0)
                    hits.Add(Sig(m, true));
        }
        return hits;
    }

    static List<string> Members(string dll, CSharpDecompiler dc, string target)
    {
        var type = FindType(dc, target);
        if (type == null) return new List<string>();
        var outp = new List<string> { $"## {dll} - members of {type.FullName}" };
        var bases = type.DirectBaseTypes.Where(b => b.Kind != TypeKind.Unknown).Select(b => b.FullName);
        outp.Add($"  base: {string.Join(", ", bases)}");
        outp.AddRange(type.Members.Select(Sig).Select(s => "  " + s));
        return outp;
    }

    static List<string> Decompile(string dll, CSharpDecompiler dc, string target, string member)
    {
        var type = FindType(dc, target);
        if (type == null) return new List<string>();
        var outp = new List<string> { $"## {dll} - decompile {type.FullName}{(member != null ? "." + member : "")}" };
        if (member != null)
        {
            var ms = ResolveMembers(type, member);
            if (ms.Count == 0) return new List<string>();
            outp.AddRange(ms.Select(m => dc.DecompileAsString(m.MetadataToken)));
        }
        else outp.Add(dc.DecompileTypeAsString(type.FullTypeName));
        return outp;
    }

    static List<string> Il(string dll, PEFile pe, CSharpDecompiler dc, string target, string member)
    {
        var type = FindType(dc, target);
        if (type == null) return new List<string>();
        var sw = new StringWriter();
        var dis = new ReflectionDisassembler(new PlainTextOutput(sw), CancellationToken.None);
        if (member != null)
        {
            var ms = ResolveMethods(type, member);
            if (ms.Count == 0) return new List<string>();
            foreach (var m in ms) dis.DisassembleMethod(pe, (MethodDefinitionHandle)m.MetadataToken);
        }
        else dis.DisassembleType(pe, (TypeDefinitionHandle)type.MetadataToken);
        var outp = new List<string> { $"## {dll} - IL {type.FullName}{(member != null ? "." + member : "")}" };
        outp.AddRange(sw.ToString().Split('\n'));
        return outp;
    }

    static List<string> Strings(string dll, string target)
    {
        var bytes = File.ReadAllBytes(dll);
        var hits = new List<string>();
        var cur = new StringBuilder();
        var flush = new Action(() =>
        {
            if (cur.Length >= 4)
            {
                var s = cur.ToString();
                if (target == null || s.IndexOf(target, StringComparison.OrdinalIgnoreCase) >= 0) hits.Add(s);
            }
            cur.Clear();
        });
        foreach (var b in bytes)
        {
            if (b >= 32 && b < 127) cur.Append((char)b);
            else flush();
        }
        flush();

        // 第二遍：UTF-16LE。
        // 第一遍只认 ASCII，于是**用户字符串堆（#US）里的字面量一个也搜不到** ——
        // C# 的字符串字面量以 UTF-16 存，ASCII 扫描会把它们看成「字符 + 0x00」交替，长度不足被丢掉。
        // 症状是 `--action strings --target DUPLICATE_ID` 返回空，而这个名字明明在 dll 里。
        // 元数据名字（get_PortraitPath、has_pck）是 UTF-8，第一遍能搜到 —— 所以那个空结果
        // 看起来像「这个字面量不存在」，实际是编码没覆盖。
        cur.Clear();
        var seen = new HashSet<string>(hits, StringComparer.Ordinal);
        for (var i = 0; i + 1 < bytes.Length; i += 2)
        {
            var lo = bytes[i];
            var hi = bytes[i + 1];
            if (hi == 0 && lo >= 32 && lo < 127) cur.Append((char)lo);
            else
            {
                if (cur.Length >= 4)
                {
                    var s = cur.ToString();
                    if ((target == null || s.IndexOf(target, StringComparison.OrdinalIgnoreCase) >= 0) && seen.Add(s))
                        hits.Add(s);
                }
                cur.Clear();
                i--; // 这一步没对上，从下一个字节重新找对齐
            }
        }
        if (cur.Length >= 4)
        {
            var tail = cur.ToString();
            if ((target == null || tail.IndexOf(target, StringComparison.OrdinalIgnoreCase) >= 0) && seen.Add(tail))
                hits.Add(tail);
        }

        return hits;
    }
}
