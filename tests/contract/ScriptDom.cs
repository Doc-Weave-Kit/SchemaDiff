using System.Text.Json;
using Microsoft.SqlServer.TransactSql.ScriptDom;

var cases = JsonSerializer.Deserialize<Fixture[]>(File.ReadAllText(args[0]))!;
foreach (var test in cases)
{
    TSqlParser parser = test.version == 2019 ? new TSql150Parser(true) : new TSql160Parser(true);
    using var input = new StringReader(test.sql);
    parser.Parse(input, out var errors);
    if (test.accepted != (errors.Count == 0))
        throw new Exception($"Mismatch for {test.version}: {test.sql} / " +
                            string.Join(", ", errors.Select(e => e.Message)));
}
Console.WriteLine($"Matched {cases.Length} synthetic parser cases");
record Fixture(int version, string sql, bool accepted);
