package dev.sirin.worky;

import android.app.Activity;
import android.content.Intent;
import android.hardware.Camera;
import android.os.Bundle;
import android.view.*;
import android.widget.*;
import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

// Preview frames stay on the phone. Only the decoded Worky link leaves this screen.
@SuppressWarnings("deprecation")
public final class Scan extends Activity implements SurfaceHolder.Callback {
    private Camera camera;
    private SurfaceView preview;
    private final ExecutorService decode=Executors.newSingleThreadExecutor();
    private final AtomicBoolean reading=new AtomicBoolean();
    private boolean resumed,ready;

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        FrameLayout frame=new FrameLayout(this);
        preview=new SurfaceView(this);
        preview.getHolder().addCallback(this);
        frame.addView(preview);
        TextView help=new TextView(this);
        help.setGravity(Gravity.CENTER);
        help.setText("PC의 Worky QR 코드를 비춰 주세요\n\n취소");
        help.setTextSize(17);
        help.setTextColor(0xffffffff);
        help.setBackgroundColor(0xcc101215);
        help.setPadding(30,44,30,96);
        help.setOnClickListener(v->finish());
        frame.addView(help,new FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM));
        setContentView(frame);
    }
    public void surfaceCreated(SurfaceHolder holder){ready=true;start();}
    public void surfaceChanged(SurfaceHolder holder,int format,int width,int height){}
    public void surfaceDestroyed(SurfaceHolder holder){ready=false;release();}
    @Override public void onResume(){super.onResume();resumed=true;start();}
    @Override public void onPause(){resumed=false;release();super.onPause();}
    @Override public void onDestroy(){decode.shutdownNow();super.onDestroy();}
    private void release(){
        if(camera==null)return;
        camera.setPreviewCallback(null);
        camera.release();
        camera=null;
    }
    private void start(){
        if(!ready||!resumed||camera!=null)return;
        try{
            Camera.CameraInfo info=new Camera.CameraInfo();
            int index=0;
            for(;index<Camera.getNumberOfCameras();index++){
                Camera.getCameraInfo(index,info);
                if(info.facing==Camera.CameraInfo.CAMERA_FACING_BACK)break;
            }
            camera=Camera.open(index);
            Camera.Parameters params=camera.getParameters();
            if(params.getSupportedFocusModes().contains(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE))
                params.setFocusMode(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE);
            Camera.Size best=params.getPreviewSize();
            for(Camera.Size size:params.getSupportedPreviewSizes()){
                if(Math.abs(size.width-1280)<Math.abs(best.width-1280))best=size;
            }
            params.setPreviewSize(best.width,best.height);
            camera.setParameters(params);
            int degrees=getWindowManager().getDefaultDisplay().getRotation()*90;
            int rotation=(info.orientation-degrees+360)%360;
            camera.setDisplayOrientation(rotation);
            Camera.Size size=camera.getParameters().getPreviewSize();
            int w=rotation%180==0?size.width:size.height;
            int h=rotation%180==0?size.height:size.width;
            float scale=Math.min(preview.getWidth()/(float)w,preview.getHeight()/(float)h);
            if(scale>0)preview.setLayoutParams(new FrameLayout.LayoutParams((int)(w*scale),(int)(h*scale),Gravity.CENTER));
            camera.setPreviewDisplay(preview.getHolder());
            camera.setPreviewCallback((bytes,source)->{
                if(bytes==null||!reading.compareAndSet(false,true))return;
                decode.execute(()->{
                    try{
                        PlanarYUVLuminanceSource image=new PlanarYUVLuminanceSource(bytes,size.width,size.height,0,0,size.width,size.height,false);
                        String link=new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(image))).getText();
                        if(link.startsWith("worky://pair#")&&link.length()<=2048){
                            runOnUiThread(()->{
                                if(resumed&&source==camera){setResult(RESULT_OK,new Intent().putExtra("link",link));finish();}
                                else reading.set(false);
                            });
                            return;
                        }
                    }catch(ReaderException|RuntimeException ignored){}
                    reading.set(false);
                });
            });
            camera.startPreview();
        }catch(Exception e){
            release();
            Toast.makeText(this,"카메라를 열 수 없어요. 연결 링크를 붙여넣으세요.",Toast.LENGTH_LONG).show();
            finish();
        }
    }
}
