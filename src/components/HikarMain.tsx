import React, { useRef, useEffect } from 'react';
import { useGeolocationBackend } from '@omnidotdev/rdk/geolocation';
import { useThree, useFrame } from '@react-three/fiber';
import GeoDataRenderer from './GeoDataRenderer';
import TerrainGenerator from '../terrain';
import { FeatureCollection, LineString, Point, MultiLineString, GeoJsonProperties } from 'geojson';
import { useStore } from '../hooks/useStore';
import { useMsgStore } from '../hooks/useMsgStore';
import { Way, Poi, SignpostWithErrorInfo } from '../../types/hikar';
import useTiler from '../hooks/useTiler';
import useIndexedFeatures from '../hooks/useIndexedFeatures';
import useRouting from '../hooks/useRouting';
import useKeyboardCameraControls from '../hooks/useKeyboardCameraControls';
import { LonLat, SphMercProjection } from 'locar';
import { RoutablePoi, RoutableWay, Signpost, HikarMainProps } from '../../types/hikar';
import BoundingBox from '../BoundingBox';
import * as THREE from 'three';


export default function HikarMain({ longitude, latitude }: HikarMainProps) {
    const addGeoData = useStore((state) => state.addGeoData);
    const addSignpost = useStore((state) => state.addSignpost);
    const setLoadingMsg = useMsgStore((state) => state.setLoadingMsg);
    const setStatusMsg = useMsgStore((state) => state.setStatusMsg);

    const { updateTiler, getElevation, getDataForTile } = useTiler("/dem/aws/{z}/{x}/{y}.png", "/map/{z}/{x}/{y}.json?outProj=4326&");
    const { updateRoutingNetwork, addRoutablePoi, findSignpostAtLonLat } = useRouting({
        routingNetworkOptions: {
            juncDistThreshold: 0.02
        },
        onDataUpdated: (data: string[]) => {
            isLoadingData.current = false;
    
            setLoadingMsg("Checking for signposts...");
            findSignpostAtLonLat({ longitude, latitude });
        },
        onSignpostFound: (signpost: SignpostWithErrorInfo) => {
     
            lastPos.current.latitude = latitude;
            lastPos.current.longitude = longitude;
            setLoadingMsg("");
            if (signpost.signpost !== null) {
                
                addSignpost(signpost.signpost);
                // printSignpost(signpost.signpost);
            } else if (signpost.reasonForNull) {
               // console.log(`Reason for no signpost: ${signpost.reasonForNull}`);
            }
        }
    });
    const { addIndexedFeature, indexedFeatures } = useIndexedFeatures();

    const lastPos = useRef<LonLat>({
        latitude: 0,
        longitude: 0
    });

    const noAccess = ["private", "no"];

    const { locar } = useGeolocationBackend();

    const { camera, size } = useThree();
    useEffect(() => {
        onPosUpdated({ longitude, latitude });
    }, [longitude, latitude]);

    const proj = new SphMercProjection();

    useKeyboardCameraControls(camera, 0.5, (pos: THREE.Vector3) => {
        const unprojected = proj.unproject([pos.x, -pos.z]);
        onPosUpdated({ longitude: longitude + unprojected[0], latitude: latitude + unprojected[1] });
    });

    const isLoadingData = useRef<boolean>(false);

    return (
        <GeoDataRenderer />
    );



    async function onPosUpdated(pos: LonLat) {
        if (!isLoadingData.current) {
            setLoadingMsg("Downloading data...");
            isLoadingData.current = true;
            const newData = await updateTiler(pos);
            const elev = getElevation(pos) ?? 0;
            setStatusMsg(`Lat: ${pos.latitude.toFixed(3)} Lon: ${pos.longitude.toFixed(3)} Elev: ${Math.round(elev)}m`);
            camera.position.setY(elev + 2);
            if (newData.length > 0) {
                setLoadingMsg("Rendering data...");
                const pois = new Array<Poi>(),
                    ways = new Array<Way>(),
                    terrains = new Array<THREE.Mesh>();

                const poisForRouting: FeatureCollection<Point> = {
                    "type": "FeatureCollection",
                    "features": new Array<Poi>()
                }, waysForRouting: FeatureCollection<LineString> = {
                    "type": "FeatureCollection",
                    "features": new Array<Way>()
                };

                for (let dataTile of newData) {
                    const tileKey = dataTile.tile.getIndex();
                    const newDem = getDataForTile(tileKey);
                    if (newDem) {
                        const terrainGenerator = new TerrainGenerator(newDem);
                        const terrain = terrainGenerator.genTerrain(locar!);
                        terrain.userData["tileKey"] = tileKey;
                        terrain.renderOrder = -1;
                        (terrain.material as THREE.MeshStandardMaterial).colorWrite = false;
                        terrains.push(terrain);
                    }
                 
                    for (let feature of (dataTile.data as FeatureCollection).features) {
                        feature.properties ??= {};
                        const props = feature.properties;
                        const hikar_id = props.hikar_id ?? 0;
                        if (!indexedFeatures[hikar_id]) {

                            const hwy = feature.properties?.highway;



                            const accessibleHighway = hwy && hwy.indexOf("motorway") == -1 && noAccess.indexOf(props.access) == -1 && noAccess.indexOf(props.foot) == -1;
                            switch (feature.geometry.type) {
                                case "Point":

                                    feature.properties.hikar_id = `poi-${props.osm_id}`;
                                    const poiForRendering = structuredClone(feature) as Poi;
                                    poiForRendering.properties!.type = props.building !== undefined ? "building" : props.place || props.natural || props.amenity;
                                    pois.push(poiForRendering);
                                    if (props.name) {
                                        const routablePoi = structuredClone(feature) as RoutablePoi;

                                        routablePoi.dist = Number.MAX_VALUE;
                                        routablePoi.bearing = 720;
                                        routablePoi.path = [];
                                        routablePoi.weight = 0.0;
                                        routablePoi.split = null;

                                        poisForRouting.features.push(routablePoi);
                                        addRoutablePoi(routablePoi);
                                    }
                                    break;
                                case "LineString":
                                    feature.properties.hikar_id = `way-${dataTile.tile.toString()}:w${feature.properties!.osm_id}`;
                                    if (accessibleHighway) {
                                        feature.properties.type = feature.properties?.designation || feature.properties?.highway;
                                        const filteredCoords = feature.geometry.coordinates.filter(coord => coord[2] !== undefined);

                                        if (filteredCoords.length >= 2) {
                                            ways.push({
                                                type: "Feature",
                                                geometry: {
                                                    "type": "LineString",
                                                    coordinates: filteredCoords
                                                },
                                                properties: { ...feature.properties, type: feature.properties?.designation || feature.properties?.highway }
                                            });
                                            const routableWay = structuredClone(feature) as RoutableWay;
                                            routableWay.boundingBox = BoundingBox.fromCoords(routableWay.geometry.coordinates);
                                            waysForRouting.features.push(routableWay);
                                        }
                                    }
                                    break;
                                case "MultiLineString":
                                    if (accessibleHighway) {
                                        const baseId = `${dataTile.tile.toString()}:w${feature.properties!.osm_id}`;

                                        const mlsCoords = (feature.geometry as MultiLineString).coordinates;
                                        let i = 0;
                                        for (let lineCoords of mlsCoords) {
                                            const filteredCoords = lineCoords.filter(coords => coords[2] !== undefined);


                                            if (filteredCoords.length >= 2) {
                                                const splitWay: Way = {
                                                    type: "Feature",
                                                    geometry: {
                                                        "type": "LineString",
                                                        coordinates: filteredCoords
                                                    },
                                                    properties: { ...feature.properties, type: feature.properties?.designation || feature.properties?.highway } as GeoJsonProperties
                                                };
                                                splitWay.properties!.hikar_id = `way-${baseId}#${i++}`;
                                                ways.push(splitWay);
                                                const routableWay = structuredClone(splitWay) as RoutableWay;
                                                routableWay.boundingBox = BoundingBox.fromCoords(routableWay.geometry.coordinates);
                                                waysForRouting.features.push(routableWay);
                                            }
                                        }
                                    }
                                    break;
                            }
                            addIndexedFeature(feature.properties!.hikar_id, feature);
                        }
                    }
                }
                setLoadingMsg("Updating routing...");
                updateRoutingNetwork(waysForRouting, poisForRouting);
              
                addGeoData(ways, pois, terrains);
            } else {
                isLoadingData.current = false;
               
                try {
                    setLoadingMsg('Checking for signposts...');
                    findSignpostAtLonLat(pos);
                } catch (e: any) {
                    console.error('Exception finding signpost!');
                    console.error(e);
                }
            }
        } 
    }

    function printSignpost(signpost: Signpost) {
        console.log('*** SIGNPOST:');
        Object.keys(signpost.arms).forEach(bearing => {
            console.log(`Arm: Bearing ${bearing} Destinations: ${JSON.stringify(signpost.arms[bearing as any as number].destinations)}`);
        });
    }
}
