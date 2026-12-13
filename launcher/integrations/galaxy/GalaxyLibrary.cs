using System;
using System.IO;
using System.Text;
using System.Runtime.InteropServices;
using System.Collections.Generic;
using System.Web.Script.Serialization;

internal static class GalaxyLibrary {
    // The system SQLite library opens the live database read-only, including its WAL.
    [DllImport("winsqlite3", CallingConvention=CallingConvention.Cdecl)] static extern int sqlite3_open_v2(byte[] file,out IntPtr db,int flags,IntPtr vfs);
    [DllImport("winsqlite3", CallingConvention=CallingConvention.Cdecl)] static extern int sqlite3_prepare_v2(IntPtr db,byte[] sql,int size,out IntPtr statement,IntPtr tail);
    [DllImport("winsqlite3", CallingConvention=CallingConvention.Cdecl)] static extern int sqlite3_close(IntPtr db);
    [DllImport("winsqlite3", CallingConvention=CallingConvention.Cdecl)] static extern int sqlite3_finalize(IntPtr statement);
    [DllImport("winsqlite3", CallingConvention=CallingConvention.Cdecl)] static extern int sqlite3_step(IntPtr statement);
    [DllImport("winsqlite3", CallingConvention=CallingConvention.Cdecl)] static extern IntPtr sqlite3_column_text16(IntPtr statement,int column);
    static byte[] Utf8(string text) { return Encoding.UTF8.GetBytes(text+"\0"); }
    static int Main() {
        var file = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),"GOG.com","Galaxy","storage","galaxy-2.0.db");
        if (!File.Exists(file)) return 0;
        IntPtr db, statement = IntPtr.Zero;
        if (sqlite3_open_v2(Utf8(file),out db,1,IntPtr.Zero)!=0) { sqlite3_close(db); return 1; }
        try {
            // A shared machine may contain multiple Galaxy accounts. Do not merge them.
            const string sql = @"WITH owned AS (
              SELECT r.userId,r.releaseKey FROM LibraryReleases r JOIN LicensedReleases l ON l.libraryId=r.id WHERE l.isOwned=1
            ) SELECT owned.releaseKey, (SELECT p.value FROM GamePieces p JOIN GamePieceTypes t ON t.id=p.gamePieceTypeId
              WHERE p.releaseKey=owned.releaseKey AND t.type IN ('originalTitle','title') AND (p.userId IS NULL OR p.userId=owned.userId)
              ORDER BY CASE t.type WHEN 'originalTitle' THEN 0 ELSE 1 END LIMIT 1),
              (SELECT p.value FROM GamePieces p JOIN GamePieceTypes t ON t.id=p.gamePieceTypeId
               WHERE p.releaseKey=owned.releaseKey AND t.type='originalImages' AND (p.userId IS NULL OR p.userId=owned.userId) LIMIT 1)
              FROM owned WHERE (SELECT COUNT(DISTINCT userId) FROM owned)=1 LIMIT 10001";
            if (sqlite3_prepare_v2(db,Utf8(sql),-1,out statement,IntPtr.Zero)!=0) return 1;
            var games=new List<object>(); var json=new JavaScriptSerializer {MaxJsonLength=Int32.MaxValue};
            int status;
            while ((status=sqlite3_step(statement))==100) {
                string key=Marshal.PtrToStringUni(sqlite3_column_text16(statement,0)), value=Marshal.PtrToStringUni(sqlite3_column_text16(statement,1));
                if (key==null || value==null) continue;
                int i=key.IndexOf('_'); if (i<=0 || i==key.Length-1) continue;
                var fields=json.Deserialize<Dictionary<string,object>>(value); object title;
                if (fields==null || !fields.TryGetValue("title",out title) || !(title is string)) continue;
                var store=key.Substring(0,i);
                var imageJson=Marshal.PtrToStringUni(sqlite3_column_text16(statement,2));
                string coverUrl=null;
                if (imageJson!=null) {
                    var images=json.Deserialize<Dictionary<string,object>>(imageJson);
                    object cover;
                    if (images!=null && images.TryGetValue("verticalCover",out cover)) coverUrl=cover as string;
                }
                games.Add(new {store=store=="gog"?"GOG":store=="steam"?"Steam":store, id=key.Substring(i+1), title=(string)title, coverUrl});
            }
            if (status!=101 || games.Count>10000) return 1;
            Console.OutputEncoding=new UTF8Encoding(false);
            Console.Write(json.Serialize(new {source="galaxy",games})); return 0;
        } finally { if (statement!=IntPtr.Zero) sqlite3_finalize(statement); sqlite3_close(db); }
    }
}
