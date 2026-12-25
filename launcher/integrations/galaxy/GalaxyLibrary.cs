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
    // A release must belong to this Galaxy account and be licensed. Never
    // export another account's activity or reveal a secret achievement.
    static List<object> Progress(IntPtr db, Dictionary<string,string> titles, string account) {
        const string sql=@"SELECT u.gameReleaseKey, u.isUnlocked,
          CASE WHEN u.isUnlocked=1 OR a.isVisible=1 THEN
            (SELECT n.name FROM LocalizedAchievements n JOIN Languages lang ON lang.id=n.languageId
             WHERE n.gameReleaseKey=u.gameReleaseKey AND n.apikey=u.apikey AND n.name<>''
             ORDER BY CASE lang.code WHEN 'en-US' THEN 0 WHEN 'en-GB' THEN 1 ELSE 2 END, lang.id LIMIT 1)
          END, u.userId
          FROM UserAchievements u JOIN Achievements a ON a.gameReleaseKey=u.gameReleaseKey AND a.apikey=u.apikey
          JOIN LibraryReleases r ON r.releaseKey=u.gameReleaseKey AND r.userId=u.userId
          JOIN LicensedReleases l ON l.libraryId=r.id AND l.isOwned=1
          WHERE u.gameReleaseKey GLOB 'gog_[0-9]*' ORDER BY u.gameReleaseKey,u.apikey LIMIT 100001";
        IntPtr stmt=IntPtr.Zero;
        var rows=new List<object>();
        try {
            if(sqlite3_prepare_v2(db,Utf8(sql),-1,out stmt,IntPtr.Zero)!=0)return null;
            string last=null;
            List<string> earned=null,locked=null;
            int status,count=0;
            while((status=sqlite3_step(stmt))==100){
                if(++count>100000 || Marshal.PtrToStringUni(sqlite3_column_text16(stmt,3))!=account)return null;
                string release=Marshal.PtrToStringUni(sqlite3_column_text16(stmt,0)),title;
                if(!titles.TryGetValue(release,out title))continue;
                if(last!=release){
                    last=release; earned=new List<string>();locked=new List<string>();
                    rows.Add(new {id="gog:"+release.Substring(4),store="GOG",title,earned,locked});
                }
                var list=Marshal.PtrToStringUni(sqlite3_column_text16(stmt,1))=="1"?earned:locked;
                string name=Marshal.PtrToStringUni(sqlite3_column_text16(stmt,2));
                list.Add(String.IsNullOrWhiteSpace(name)?"Hidden achievement":name.Trim());
            }
            return status==101?rows:null;
        } finally { if(stmt!=IntPtr.Zero)sqlite3_finalize(stmt); }
    }
    // The Amazon Games app keeps every game its account owns in this file, installed or not.
    static int Amazon() {
        var file = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Amazon Games","Data","Games","Sql","GameProductInfo.sqlite");
        if (!File.Exists(file)) return 0;
        IntPtr db, statement = IntPtr.Zero;
        if (sqlite3_open_v2(Utf8(file),out db,1,IntPtr.Zero)!=0) { sqlite3_close(db); return 1; }
        try {
            if (sqlite3_prepare_v2(db,Utf8("SELECT ProductIdStr, ProductTitle FROM DbSet LIMIT 10001"),-1,out statement,IntPtr.Zero)!=0) return 1;
            var games=new List<object>(); int status;
            while ((status=sqlite3_step(statement))==100) {
                string id=Marshal.PtrToStringUni(sqlite3_column_text16(statement,0)), title=Marshal.PtrToStringUni(sqlite3_column_text16(statement,1));
                if (String.IsNullOrWhiteSpace(id) || String.IsNullOrWhiteSpace(title)) continue;
                if (games.Count==10000) return 4;
                games.Add(new {store="Amazon", id, title=title.Trim()});
            }
            if (status!=101) return 1;
            Console.OutputEncoding=new UTF8Encoding(false);
            Console.Write(new JavaScriptSerializer {MaxJsonLength=Int32.MaxValue}.Serialize(new {source="amazon-account",games})); return 0;
        } finally { if (statement!=IntPtr.Zero) sqlite3_finalize(statement); sqlite3_close(db); }
    }
    static int Main(string[] args) {
        if (args.Length==1 && args[0]=="--amazon") return Amazon();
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
              ,owned.userId,(SELECT COUNT(DISTINCT userId) FROM owned)
              FROM owned LIMIT 10001";
            if (sqlite3_prepare_v2(db,Utf8(sql),-1,out statement,IntPtr.Zero)!=0) return 1;
            var games=new List<object>(); var json=new JavaScriptSerializer {MaxJsonLength=Int32.MaxValue};
            int status; string accountRef=null,account=null; int rows=0;
            var titles=new Dictionary<string,string>();
            while ((status=sqlite3_step(statement))==100) {
                if (++rows>10000) return 4;
                if (Marshal.PtrToStringUni(sqlite3_column_text16(statement,4))!="1") return 2;
                string user=Marshal.PtrToStringUni(sqlite3_column_text16(statement,3));
                if (String.IsNullOrWhiteSpace(user)) return 2;
                account=user;
                if (accountRef==null) using (var hash=System.Security.Cryptography.SHA256.Create()) {
                    accountRef=BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes("galaxy:"+user))).Replace("-","").ToLowerInvariant();
                }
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
                titles[key]=(string)title;
                games.Add(new {store=store=="gog"?"GOG":store=="steam"?"Steam":store, id=key.Substring(i+1), title=(string)title, coverUrl});
            }
            if (status!=101) return 1;
            if (rows==0) return 3;
            if (games.Count!=rows) return 4;
            Console.OutputEncoding=new UTF8Encoding(false);
            var progress=args.Length==1 && args[0]=="--achievements" ? Progress(db,titles,account) : null;
            Console.Write(json.Serialize(new {source="galaxy",accountRef,games,progress})); return 0;
        } finally { if (statement!=IntPtr.Zero) sqlite3_finalize(statement); sqlite3_close(db); }
    }
}
