using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using ICSharpCode.Decompiler;
using ICSharpCode.Decompiler.CSharp;
using ICSharpCode.Decompiler.Metadata;
using ICSharpCode.Decompiler.TypeSystem;

static class DpMetadata
{
    static int Main(string[] args)
    {
        if (args.Length != 1 && !(args.Length == 2 && args[0] == "--properties")) return 2;
        var path = Path.Combine(AppContext.BaseDirectory, "..", "api-probe", "ICSharpCode.Decompiler.dll");
        System.Reflection.Assembly.LoadFrom(path);
        return args.Length == 1 ? Read(args[0]) : Properties(args[1]);
    }

    static int Properties(string path)
    {
        var rows = new Dictionary<string,string>();
        using var pe = new PEFile(path);
        var resolver = new UniversalAssemblyResolver(path, false, pe.Metadata.DetectTargetFrameworkId());
        var dc = new CSharpDecompiler(pe, resolver, new DecompilerSettings());
        foreach (var type in dc.TypeSystem.MainModule.TypeDefinitions)
            foreach (var prop in type.Properties)
                rows[type.FullName + "." + prop.Name] = "{ " + (prop.CanGet ? "get; " : "") + (prop.CanSet ? "set; " : "") + "}";
        Console.WriteLine(System.Text.Json.JsonSerializer.Serialize(rows));
        return 0;
    }

    static int Read(string dir)
    {
        var rows = new Dictionary<string,string>();
        foreach (var file in new[] { "Project.Scripts.Runtime.dll.bytes", "Project.Data.Runtime.dll.bytes", "aot_meta/Project.Plugins.dll.bytes" })
        {
            var path = Path.Combine(dir, file);
            if (!File.Exists(path)) continue;
            using var pe = new PEFile(path);
            var resolver = new UniversalAssemblyResolver(path, false, pe.Metadata.DetectTargetFrameworkId());
            resolver.AddSearchDirectory(dir);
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
}
