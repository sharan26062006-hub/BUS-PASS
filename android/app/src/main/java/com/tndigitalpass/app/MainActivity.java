package com.tndigitalpass.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        ensureFirebaseInitialized();
        super.onCreate(savedInstanceState);
    }

    private void ensureFirebaseInitialized() {
        if (FirebaseApp.getApps(this).isEmpty()) {
            FirebaseOptions options = new FirebaseOptions.Builder()
                .setProjectId(getString(R.string.tn_firebase_project_id))
                .setApplicationId(getString(R.string.tn_firebase_app_id))
                .setApiKey(getString(R.string.tn_firebase_api_key))
                .setGcmSenderId(getString(R.string.tn_firebase_sender_id))
                .setStorageBucket(getString(R.string.tn_firebase_storage_bucket))
                .build();
            FirebaseApp.initializeApp(this, options);
        }
    }
}
