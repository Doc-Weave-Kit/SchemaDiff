const basic = 'CREATE TABLE dbo.Customer (\n    Id int NOT NULL,\n    Name varchar(100) NULL\n);';
const key = 'CREATE TABLE dbo.Invoice (\n    Id int NOT NULL CONSTRAINT PK_Invoice PRIMARY KEY NONCLUSTERED,\n    Total int NOT NULL\n        CONSTRAINT DF_Total DEFAULT (0)\n);\nCREATE INDEX IX_Total ON dbo.Invoice(Total);';
const cci = 'CREATE PARTITION FUNCTION Months(int)\nAS RANGE RIGHT FOR VALUES (1, 2);\nCREATE PARTITION SCHEME HistoryPS\nAS PARTITION Months ALL TO ([PRIMARY]);\nCREATE TABLE dbo.History (\n    MonthId int NOT NULL\n) ON HistoryPS(MonthId);\nCREATE CLUSTERED COLUMNSTORE INDEX CCI\nON dbo.History ON HistoryPS(MonthId);';
export const examples = {
    index: [basic, basic + '\nCREATE NONCLUSTERED INDEX IX_Customer ON dbo.Customer(Id) INCLUDE(Name);'],
    expand: [basic, basic.replace('100', '200')],
    same: [basic, basic.replace('dbo.Customer', '[Customer]').replace('int', 'INTEGER')],
    keys: [key, key.replace('(0)', '(1)').replace('(Total);', '(Total DESC);')],
    partial: [basic + '\nCREATE TABLE dbo.Legacy (Id int NULL);', basic],
    drift: [basic.replace('100', '50'), basic.replace('100', '200')],
    aligned: [cci.slice(0, cci.indexOf('CREATE CLUSTERED')), cci],
    check: [basic, basic + '\nALTER TABLE dbo.Customer WITH CHECK ADD CONSTRAINT CK_Id CHECK (Id >= 0);'],
    rename: [basic, basic.replace('Name varchar', 'FullName varchar')],
    cci: [cci, cci.replace('1, 2', '1, 2, 3')]
};
// Applied only to a single worker request after the user accepts the example dialog.
export const demoOptions = {
    expand: {}, index: {}, drift: {}, check: {}, keys: { dependencies: true }, aligned: { columnstore: true },
    rename: { allowRename: true, referencesReviewed: true, renames: 'dbo.Customer.Name -> dbo.Customer.FullName' }
};
