from fastapi import FastAPI
app=FastAPI()
@app.post('/predict')
def predict():
    return {'riskScore':42,'diseaseBreakdown':{'heart':0.3,'stroke':0.2,'diabetes':0.1}}
