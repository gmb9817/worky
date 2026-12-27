package dev.sirin.worky;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.*;
import android.speech.RecognizerIntent;
import android.view.*;
import android.webkit.*;
import android.widget.Toast;
import android.widget.FrameLayout;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.JSONObject;

public final class Main extends Activity {
    private final ExecutorService jobs=Executors.newFixedThreadPool(4);
    private WebView browser;
    private ValueCallback<Uri[]> photo;
    private String voiceId;
    private boolean active;
    private static final String ORIGIN="https://worky.invalid/";
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        browser=new WebView(this);
        browser.setBackgroundColor(0xff15181c);
        FrameLayout frame=new FrameLayout(this);
        frame.setBackgroundColor(0xff15181c);
        frame.addView(browser,new FrameLayout.LayoutParams(-1,-1));
        if(Build.VERSION.SDK_INT>=30){
            getWindow().setDecorFitsSystemWindows(false);
            frame.setOnApplyWindowInsetsListener((v,insets)->{
                android.graphics.Insets i=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.ime()|WindowInsets.Type.displayCutout());
                v.setPadding(i.left,i.top,i.right,i.bottom);return WindowInsets.CONSUMED;
            });
        }
        WebSettings settings=browser.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        browser.addJavascriptInterface(new Device(),"WorkyAndroid");
        browser.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                String url=r.getUrl().toString();
                if(url.startsWith(ORIGIN)){
                    String file=url.substring(ORIGIN.length());
                    if(file.matches("[a-z0-9-]+\\.(js|css|html|png)")){
                        String type=file.endsWith("js")?"text/javascript":file.endsWith("css")?"text/css":file.endsWith("png")?"image/png":"text/html";
                        try{
                            Map<String,String> headers=new HashMap<>();
                            headers.put("Content-Security-Policy","default-src 'self'; object-src 'none'; connect-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; base-uri 'none'");
                            return new WebResourceResponse(type,"UTF-8",200,"OK",headers,getAssets().open(file));
                        }catch(IOException ignored){}
                    }
                }
                return new WebResourceResponse("text/plain","UTF-8",404,"Not found",null,new ByteArrayInputStream(new byte[0]));
            }
        });
        browser.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> callback,FileChooserParams params){
                if(photo!=null)photo.onReceiveValue(null);
                photo=callback;
                try{
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*"),1);
                }catch(ActivityNotFoundException e){photo.onReceiveValue(null);photo=null;}
                return true;
            }
        });
        setContentView(frame);
        if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0,this::navigateBack);
        browser.loadUrl(ORIGIN+"index.html");
    }
    private void navigateBack(){
        browser.evaluateJavascript("window.workyBack?.()",result->{if(!"true".equals(result))moveTaskToBack(true);});
    }
    @Override public void onBackPressed(){navigateBack();}
    @Override public void onResume(){super.onResume();active=true;}
    @Override public void onPause(){active=false;super.onPause();}
    @Override public void onDestroy(){jobs.shutdownNow();browser.destroy();super.onDestroy();}
    private void js(String script){runOnUiThread(()->{if(!isDestroyed())browser.evaluateJavascript(script,null);});}
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(code==5&&result==RESULT_OK&&data!=null)
            js("window.workyScan("+JSONObject.quote(data.getStringExtra("link"))+")");
        if(code==1&&photo!=null){
            Uri uri=result==RESULT_OK&&data!=null?data.getData():null;
            photo.onReceiveValue(uri!=null&&"content".equals(uri.getScheme())?new Uri[]{uri}:null);photo=null;
        }
        if(code==2&&result==RESULT_OK&&data!=null){
            ArrayList<String> choices=data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if(choices!=null&&!choices.isEmpty())js("window.workyVoice("+JSONObject.quote(voiceId)+","+JSONObject.quote(choices.get(0))+")");
        }
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results){
        super.onRequestPermissionsResult(code,permissions,results);
        if(code==4){
            if(results.length>0&&results[0]==PackageManager.PERMISSION_GRANTED)startActivityForResult(new Intent(this,Scan.class),5);
            else Toast.makeText(this,"카메라 권한 없이 연결 링크를 붙여넣을 수 있어요.",Toast.LENGTH_LONG).show();
        }
        if(code==3)js("window.workyPermission("+(results.length>0&&results[0]==PackageManager.PERMISSION_GRANTED)+")");
    }
    final class Device {
        @JavascriptInterface public String model(){return Build.MODEL;}
        @JavascriptInterface public String route(){return Routes.path();}
        @JavascriptInterface public void scan(){
            runOnUiThread(()->{
                if(checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED)
                    startActivityForResult(new Intent(Main.this,Scan.class),5);
                else requestPermissions(new String[]{Manifest.permission.CAMERA},4);
            });
        }
        @JavascriptInterface public String address(){return Connection.address(Main.this);}
        @JavascriptInterface public String token(){return Connection.token(Main.this);}
        @JavascriptInterface public void save(String url,String key){
            try{Connection.save(Main.this,url,key);}catch(Exception e){throw new IllegalStateException("기기 키 저장 실패");}
        }
        @JavascriptInterface public void forget(){
            stopService(new Intent(Main.this,Monitor.class));
            Connection.forget(Main.this);
            getSystemService(NotificationManager.class).cancel(12);
            getSystemService(NotificationManager.class).cancel(13);
            Summary.update(Main.this,-1,0);
        }
        @JavascriptInterface public void post(String id,String url,String key,String body){
            jobs.execute(()->{
                String result;
                try{result=Connection.post(url,key,body);}
                catch(Exception e){result="0:{}";}
                int ix=result.indexOf(':');
                js("window.workyResult?.("+JSONObject.quote(id)+","+result.substring(0,ix)+","+JSONObject.quote(result.substring(ix+1))+")");
            });
        }
        @JavascriptInterface public void dictate(String id){
            voiceId=id;
            runOnUiThread(()->{
                try{startActivityForResult(new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE,"ko-KR"),2);}
                catch(ActivityNotFoundException e){Toast.makeText(Main.this,"음성 인식 앱이 필요합니다.",Toast.LENGTH_LONG).show();}
            });
        }
        @JavascriptInterface public void enableAlerts(){
            if(Build.VERSION.SDK_INT>=33)runOnUiThread(()->requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},3));
        }
        @JavascriptInterface public void report(int running,int waiting,boolean enabled){
            runOnUiThread(()->{
                Summary.update(Main.this,running,waiting);
                Intent i=new Intent(Main.this,Monitor.class);
                if(!enabled){stopService(i);getSystemService(NotificationManager.class).cancel(12);return;}
                if(active&&running>0&&!Monitor.started&&getSystemService(NotificationManager.class).areNotificationsEnabled()){
                    try{startForegroundService(i.putExtra("running",running).putExtra("waiting",waiting));}
                    catch(RuntimeException e){Toast.makeText(Main.this,"백그라운드 알림 설정을 확인하세요.",Toast.LENGTH_SHORT).show();}
                }
            });
        }
    }
}
