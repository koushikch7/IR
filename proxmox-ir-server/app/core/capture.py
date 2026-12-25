"""Conservative replay policy. Never edit archived captures in place."""
def usable(p):
    if len(p)>=6 and all(isinstance(t,int) and t>0 for t in p):return p
    # Keep only an intact leading standard NEC frame if trailing capture is corrupt.
    f=p[:67]; bits=f[3:66:2]
    if (len(f)==67 and 8000<f[0]<10000 and 3800<f[1]<5000 and all(350<t<800 for t in f[2::2]) and all(350<t<800 or 1300<t<2000 for t in bits)):
        data=[sum(int(t>1000)<<i for i,t in enumerate(bits[k:k+8])) for k in range(0,32,8)]
        if data[0]^data[1]==255 and data[2]^data[3]==255:return f
    return []
